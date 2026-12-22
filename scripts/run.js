import { app, account } from "../server/app.js";
import { seedHistory } from "./history.js";
import { Visit, User, clock } from "../server/models.js";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import m from "mongoose";
const mode = process.argv[2],
  local = ["demo", "test", "local"].includes(mode);
export let db;
async function setup() {
  if (local)
    db = await MongoMemoryReplSet.create({
      binary: { version: "8.0.12" },
      replSet: { count: 1 },
    });
  else if (
    !process.env.MONGO_URI ||
    !process.env.APP_URL ||
    !(process.env.JWT_SECRET?.length >= 32)
  )
    throw Error();
  await m.connect(local ? db.getUri("clinicflow") : process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  await Promise.all(Object.values(m.models).map((model) => model.init()));
  console.log(
    (await m.connection.db.listCollections().toArray()).map((c) => c.name),
  );
  if (mode === "seed") {
    if (!(await User.exists({ role: "admin" })))
      await account({
        name: "Administrator",
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
        role: "admin",
      });
    return m.disconnect();
  }
  if (local) {
    const day = clock().slice(0, 10);
    const profiles = {};
    for (const [key, name] of Object.entries({
      admin: "Salma Adel",
      receptionist: "Amr Salem",
      doctor: "Nour Ali",
      doctor2: "Karim Omar",
      patient: "Laila Samir",
      patient2: "Yara Amin",
      patient3: "Ziad Tarek",
      doctor3: "Sara Fawzy",
      patient4: "Ahmed Hassan",
      ...(mode !== "test" || process.argv[3] === "history"
        ? {
            patient5: "Hana Mostafa",
            patient6: "Omar Khaled",
            patient7: "Mariam Adel",
            patient8: "Rana Gamal",
          }
        : {}),
    })) {
      profiles[key] = await account({
        name,
        role: key.replace(/\d/, ""),
        email: key + "@demo.test",
        password: "Clinic384!",
        specialty:
          key === "doctor"
            ? "Family medicine"
            : key === "doctor3"
              ? "Pediatrics"
              : "Dermatology",
        days: "0123456",
        start: 8,
        end: 20,
        fee: 450,
        phone: "0100000000" + (key.match(/\d/)?.[0] || 1),
        dob: "1995-03-01",
      });
    }
    for (const [i, key] of ["patient", "patient2", "patient3"].entries())
      await Visit.create({
        patient: profiles[key].id,
        doctor: profiles.doctor.id,
        day,
        slot: day + "T" + (10 + i) + ":00",
        fee: 450,
        ...(i < 2 ? { status: "Waiting", ticket: i + 1 } : {}),
      });
    if (mode !== "test" || process.argv[3] === "history")
      await seedHistory(profiles, day);
  }
  if (mode === "test") return;
  if (["dev", "local"].includes(mode))
    app.use(
      (
        await import("vite").then((v) =>
          v.createServer({ root: "client", server: { middlewareMode: true } }),
        )
      ).middlewares,
    );
  const port = local ? 3850 : Number(process.env.PORT || 3850);
  const server = app.listen(port, local ? "127.0.0.1" : "0.0.0.0", () =>
    console.log(
      "ClinicFlow listening at " +
        (local ? "http://localhost:3850" : process.env.APP_URL),
    ),
  );
  server.on("error", async (e) => {
    console.error("Could not listen on port", port, e.code);
    await db?.stop();
    process.exit(1);
  });
  const stop = async () => {
    server.close();
    await m.disconnect();
    await db?.stop();
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
try {
  await setup();
} catch (e) {
  console.error(
    "Startup failed",
    e.name,
    local ? e.message : "Check environment and database access",
  );
  process.exit(1);
}
