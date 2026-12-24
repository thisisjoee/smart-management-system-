import { app, account } from "../server/app.js";
import { User } from "../server/models.js";
import m from "mongoose";
const mode = process.argv[2],
  local = ["demo", "local"].includes(mode);
let db;
async function setup() {
  if (local) {
    const { MongoMemoryReplSet } = await import("mongodb-memory-server-core");
    db = await MongoMemoryReplSet.create({
      binary: { version: "8.0.12" },
      replSet: { count: 1 },
    });
  } else if (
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
    await account({
      role: "admin",
      name: "Salma Adel",
      email: "admin@demo.test",
      password: "Clinic384!",
    });
    for (const [key, name, specialty] of [
      ["doctor", "Nour Ali", "Family medicine"],
      ["doctor2", "Karim Omar", "Dermatology"],
      ["doctor3", "Sara Fawzy", "Pediatrics"],
    ]) {
      await account({
        role: "doctor",
        name,
        specialty,
        email: key + "@demo.test",
        password: "Clinic384!",
        days: "0123456",
        start: 8,
        end: 20,
        fee: 450,
      });
    }
  }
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
