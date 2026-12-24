import m from "mongoose";
const str = { type: String, required: true, trim: true, maxlength: 2000 };
const ref = (type) => ({
  type: m.Schema.Types.ObjectId,
  ref: type,
  required: true,
});
const money = { type: Number, required: true, min: 0, max: 100000 };
const model = (name, fields, indexes = []) => {
  const schema = new m.Schema(fields, { timestamps: true });
  for (const index of indexes) schema.index(...index);
  return m.model(name, schema, name);
};
export const User = model("users", {
  name: { ...str, maxlength: 80 },
  email: {
    ...str,
    unique: true,
    lowercase: true,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
  role: { ...str, enum: ["admin", "receptionist", "doctor", "patient"] },
  googleSub: { type: String, unique: true, sparse: true, select: false },
  hash: {
    ...str,
    select: false,
    required() {
      return !this.googleSub;
    },
  },
  version: { type: Number, default: 0 },
  reset: { type: String, select: false },
  expires: { type: Date, select: false },
});
const profile = { user: { ...ref("users"), unique: true }, name: str };
export const Admin = model("admins", { ...profile });
export const Receptionist = model("receptionists", { ...profile });
export const Doctor = model("doctors", {
  ...profile,
  specialty: str,
  days: { ...str, match: /^[0-6]{1,7}$/ },
  start: { type: Number, required: true, min: 0, max: 23 },
  end: { type: Number, required: true, min: 1, max: 24 },
  fee: money,
});
export const Patient = model("patients", {
  ...profile,
  phone: { ...str, match: /^\+?[0-9]{8,15}$/ },
  dob: { type: Date, required: true, max: () => new Date() },
});
const unique = (partialFilterExpression) => ({
  unique: true,
  partialFilterExpression,
});
export const Visit = model(
  "appointments",
  {
    doctor: ref("doctors"),
    patient: ref("patients"),
    slot: str,
    day: str,
    status: {
      ...str,
      enum: ["Booked", "Waiting", "Consulting", "Completed", "Cancelled"],
      default: "Booked",
    },
    reserved: { type: Boolean, default: true },
    ticket: Number,
    notes: { type: String, maxlength: 2000 },
    fee: money,
  },
  [
    ...["doctor", "patient"].map((key) => [
      { [key]: 1, slot: 1 },
      unique({ reserved: true }),
    ]),
    [{ doctor: 1, day: 1, ticket: 1 }, unique({ ticket: { $exists: true } })],
    [{ doctor: 1 }, unique({ status: "Consulting" })],
  ],
);
export const Rx = model("prescriptions", {
  appointment: { ...ref("appointments"), unique: true },
  text: str,
});
export const Bill = model("invoices", {
  appointment: { ...ref("appointments"), unique: true },
  amount: money,
  paid: { type: Boolean, default: false },
  paidAt: Date,
});
export const Audit = model(
  "assistant_actions",
  {
    admin: ref("users"),
    appointment: ref("appointments"),
    action: { ...str, enum: ["book", "move", "cancel"] },
    previous: String,
    next: String,
    confirmation: { ...str, unique: true },
  },
  [[{ createdAt: -1 }, {}]],
);
export function clock(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Cairo",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(date)
    .replace(" ", "T");
}
export const profileFor = (role) =>
  ({
    admin: Admin,
    receptionist: Receptionist,
    doctor: Doctor,
    patient: Patient,
  })[role];
