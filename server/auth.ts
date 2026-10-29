import {
  createHmac,
  timingSafeEqual,
  randomBytes,
  scryptSync,
} from "node:crypto";
import type { RequestHandler } from "express";
export function auth(
  secret: string,
  user: string,
  password: string,
  secure: boolean,
) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  const sign = (data: string) =>
    createHmac("sha256", secret).update(data).digest("base64url");
  const check: RequestHandler = (req, res, next) => {
    const token = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("session="))
      ?.slice(8);
    if (!token) {
      res.status(401).json({ error: "Entre para continuar." });
      return;
    }
    const [data, sig] = token.split(".");
    const expected = sign(data || "");
    if (
      !sig ||
      sig.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ||
      Number(data) < Date.now()
    ) {
      res.status(401).json({ error: "Sessão expirada." });
      return;
    }
    next();
  };
  const login: RequestHandler = (req, res) => {
    const input = req.body;
    if (
      typeof input?.password !== "string" ||
      input.password.length > 256 ||
      input.user !== user ||
      !timingSafeEqual(hash, scryptSync(input.password, salt, 32))
    ) {
      res.status(401).json({ error: "Usuário ou senha incorretos." });
      return;
    }
    const data = String(Date.now() + 8 * 3600000);
    res.cookie("session", `${data}.${sign(data)}`, {
      httpOnly: true,
      sameSite: "strict",
      secure,
      maxAge: 8 * 3600000,
      path: "/",
    });
    res.json({ ok: true });
  };
  return { check, login };
}
