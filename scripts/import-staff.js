import "dotenv/config";
import fs from "node:fs";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { User, Admin, Doctor } from "../server/models.js";

// One-time import from a private local snapshot, never part of web startup.
async function run() {
  const uri = process.env.MONGO_URI;
  if (!uri || !uri.split("?")[0].endsWith("/clinicflow")) {
    console.error("Set MONGO_URI in .env with the database path /clinicflow.");
    process.exitCode = 1;
    return;
  }
  const {users, doctors} = JSON.parse(fs.readFileSync("secrets/clinic-staff.json","utf8"));
  if (users.length !== 4 || doctors.length !== 3 ||
      users.filter(u=>u.role==="admin").length !== 1 ||
      !doctors.every(d=>users.some(u=>u._id===d.user && u.role==="doctor")) ||
      new Set(doctors.map(d=>d.user)).size !== 3) throw Error();
  await mongoose.connect(uri, {serverSelectionTimeoutMS:12000});
  const models = Object.values(mongoose.models);
  for (const model of models) {
    if (await model.exists({})) {
      console.error("Destination already contains records. No accounts imported.");
      process.exitCode = 1;
      return;
    }
  }
  await Promise.all(models.map(model=>model.init()));
  const file = "secrets/first-login.json";
  if (!fs.existsSync(file)) {
    const passwords = Object.fromEntries(users.map(u=>[u.email,crypto.randomBytes(24).toString("base64url")]));
    fs.writeFileSync(file, JSON.stringify(passwords,null,2), {flag:"wx",mode:0o600});
  }
  const passwords = JSON.parse(fs.readFileSync(file,"utf8"));
  const accounts = await Promise.all(users.map(async ({_id,name,email,role})=>{
    const password = passwords[email];
    if (typeof password !== "string" || password.length < 24) throw Error();
    return {_id,name,email,role,hash:await bcrypt.hash(password,12)};
  }));
  const admins = users
    .filter((u) => u.role === "admin")
    .map((u) => ({ user: u._id, name: u.name }));
  await mongoose.connection.transaction(async session=>{
    for(const model of models) if(await model.exists({}).session(session)) throw Error();
    await User.insertMany(accounts,{session});
    await Admin.insertMany(admins,{session});
    await Doctor.insertMany(doctors,{session});
  });
  for (const model of models) console.log(model.collection.name, await model.countDocuments());
  console.log("Staff imported. Store the unique passwords in secrets/first-login.json securely.");
}
try {
  await run();
} catch (error) {
  console.error("Import stopped.", error.name, "Check the local snapshot, database user, URI and IP access.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
