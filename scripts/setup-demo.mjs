import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
const example = await readFile(
  new URL("../.env.example", import.meta.url),
  "utf8",
);
try {
  await writeFile(
    new URL("../.env", import.meta.url),
    example
      .replace(
        "RH_PASSWORD=",
        "RH_PASSWORD=" + randomBytes(18).toString("base64url"),
      )
      .replace(
        "SESSION_SECRET=",
        "SESSION_SECRET=" + randomBytes(32).toString("hex"),
      ),
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Demonstração configurada em .env. Usuário: rh. Consulte RH_PASSWORD nesse arquivo para entrar. Execute npm run dev e abra http://localhost:5173.",
  );
} catch (e) {
  if (e.code === "EEXIST") {
    console.error(
      ".env já existe e foi preservado. Configure-o manualmente ou utilize o existente.",
    );
    process.exitCode = 1;
  } else throw e;
}
