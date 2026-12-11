import { createHmac, timingSafeEqual } from "node:crypto";
import type { RequestHandler, Response } from "express";
import { Users } from "./users.js";
export function auth(
  secret: string,
  user: string,
  password: string,
  secure: boolean,
  users?: Users,
) {
  const store = users ?? new Users(undefined, "magnumtires.com.br");
  if (!users) store.bootstrap(user, password);
  const recoveryVersion = Number.parseInt(
    createHmac("sha256", secret)
      .update(`${user}\0${password}`)
      .digest("hex")
      .slice(0, 12),
    16,
  );
  store.configureRecovery(user, password, recoveryVersion);
  const sign = (data: string) =>
    createHmac("sha256", secret).update(data).digest("base64url");
  const issue = (res: Response, account: { id: string; version: number }) => {
    const data = Buffer.from(
      JSON.stringify({
        id: account.id,
        version: account.version,
        exp: Date.now() + 8 * 3600000,
      }),
    ).toString("base64url");
    res.cookie("session", `${data}.${sign(data)}`, {
      httpOnly: true,
      sameSite: "strict",
      secure,
      maxAge: 8 * 3600000,
      path: "/",
    });
  };
  const check: RequestHandler = (req, res, next) => {
    try {
      const token = req.headers.cookie
        ?.split(";")
        .map((c) => c.trim())
        .find((c) => c.startsWith("session="))
        ?.slice(8);
      const parts = token?.split(".");
      if (!parts || parts.length !== 2) throw new Error();
      const [data, sig] = parts;
      const expected = sign(data);
      if (
        Buffer.byteLength(sig) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
      )
        throw new Error();
      const payload = JSON.parse(Buffer.from(data, "base64url").toString());
      const account = store.find(payload.id);
      if (
        !account ||
        !store.canAccess(account) ||
        !Number.isFinite(payload.exp) ||
        payload.exp <= Date.now() ||
        account.version !== payload.version
      )
        throw new Error();
      res.locals.account = account.email || account.username;
      res.locals.user = store.public(account);
      if (
        account.mustChangePassword &&
        !(
          (req.method === "GET" && req.path === "/session") ||
          (req.method === "POST" &&
            ["/account/password", "/logout"].includes(req.path))
        )
      ) {
        res
          .status(403)
          .json({
            error: "Defina uma nova senha para continuar.",
            code: "PASSWORD_CHANGE_REQUIRED",
          });
        return;
      }
      next();
    } catch {
      res.status(401).json({ error: "Entre para continuar." });
    }
  };
  const login: RequestHandler = (req, res, next) => {
    void store
      .verify(req.body?.user, req.body?.password)
      .then((account) => {
        if (!account) {
          res
            .status(401)
            .json({ error: "E-mail, usuário ou senha incorretos." });
          return;
        }
        issue(res, account);
        res.json({ ok: true });
      })
      .catch(next);
  };
  return { check, login, issue, users: store };
}
