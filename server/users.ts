import {
  randomBytes,
  randomUUID,
  scryptSync,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
const derive = promisify(scrypt);
export const recoveryAdminId = "system:recovery-admin";
export type PublicUser = {
  id: string;
  username: string;
  email?: string;
  name: string;
  role: "master" | "user";
  active: boolean;
  recovery?: boolean;
  mustChangePassword?: boolean;
};
type StoredUser = PublicUser & { salt: string; hash: string; version: number };
export class UserError extends Error {}
export class Users {
  private rows: StoredUser[] = [];
  private recovery?: StoredUser;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private file?: string,
    readonly emailDomain?: string,
  ) {}
  static async open(file: string, emailDomain = "magnumtires.com.br") {
    const store = new Users(
      file,
      emailDomain.trim().toLowerCase().replace(/^@/, ""),
    );
    try {
      store.rows = JSON.parse(await readFile(file, "utf8"));
      if (Array.isArray(store.rows))
        store.rows = store.rows.map((u) => ({
          ...u,
          active: u.active !== false,
        }));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      store.rows = [];
      await store.save();
    }
    if (!Array.isArray(store.rows))
      throw new Error("Cadastro de usuários inválido.");
    return store;
  }
  bootstrap(username: string, password: string) {
    const salt = randomBytes(16).toString("hex");
    this.rows = [
      {
        id: randomUUID(),
        username: username.trim().toLowerCase(),
        name: "Administrador",
        role: "master",
        active: true,
        salt,
        hash: scryptSync(password, salt, 32).toString("hex"),
        version: 1,
      },
    ];
  }
  configureRecovery(username: string, password: string, version: number) {
    const salt = randomBytes(16).toString("hex");
    this.recovery = {
      id: recoveryAdminId,
      username: username.trim().toLowerCase(),
      name: "Recuperação do sistema",
      role: "master",
      active: true,
      recovery: true,
      version,
      salt,
      hash: scryptSync(password, salt, 32).toString("hex"),
    };
  }
  public(user: StoredUser): PublicUser {
    const { id, username, name, role } = user;
    return {
      id,
      username,
      name,
      role,
      active: user.active !== false,
      ...(user.recovery ? { recovery: true } : {}),
      ...(user.mustChangePassword ? { mustChangePassword: true } : {}),
      ...(user.email ? { email: user.email } : {}),
    };
  }
  list() {
    return [
      ...(this.recovery ? [this.recovery] : []),
      ...this.rows.filter(
        (u) => !this.recovery || !!u.email || u.role !== "master",
      ),
    ].map((u) => this.public(u));
  }
  find(id: string) {
    return this.recovery?.id === id
      ? this.recovery
      : this.rows.find((u) => u.id === id);
  }
  async verify(username: unknown, password: unknown) {
    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      password.length > 256
    )
      return;
    const candidates =
      this.recovery?.username === username.trim().toLowerCase()
        ? [this.recovery]
        : this.rows;
    const user = candidates.find(
      (u) =>
        u.username === username.trim().toLowerCase() ||
        u.email === username.trim().toLowerCase(),
    );
    const hash = (await derive(
      password,
      user?.salt ?? "invalid-account-salt",
      32,
    )) as Buffer;
    if (
      user &&
      this.canAccess(user) &&
      timingSafeEqual(hash, Buffer.from(user.hash, "hex"))
    )
      return user;
  }
  canAccess(user: PublicUser) {
    if (user.active === false) return false;
    if (user.recovery) return user.id === this.recovery?.id;
    if (!this.recovery && user.role === "master" && !user.email) return true;
    return (
      !this.emailDomain || (!!user.email && this.corporateEmail(user.email))
    );
  }
  private corporateEmail(email: string) {
    return (
      z.string().email().max(254).safeParse(email).success &&
      (!this.emailDomain || email.split("@")[1] === this.emailDomain)
    );
  }
  private validateEmail(value: unknown) {
    const email = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (!this.corporateEmail(email))
      throw new UserError(
        this.emailDomain
          ? `Use um e-mail @${this.emailDomain}.`
          : "Informe um e-mail válido.",
      );
    return email;
  }
  private master(id: string) {
    const user = this.find(id);
    if (
      !user ||
      user.role !== "master" ||
      user.mustChangePassword ||
      !this.canAccess(user)
    )
      throw new UserError("Somente o administrador pode gerenciar os acessos.");
    return user;
  }
  private mutate<T>(work: () => Promise<T>): Promise<T> {
    const pending = this.queue.then(work);
    this.queue = pending.catch(() => {});
    return pending;
  }
  private async save(rows = this.rows) {
    if (!this.file) return;
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const tmp = `${this.file}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(rows), { mode: 0o600 });
    await rename(tmp, this.file);
  }
  private validatePassword(password: unknown): asserts password is string {
    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 256
    )
      throw new UserError("Use uma senha de 12 a 256 caracteres.");
  }
  create(
    input: { email?: unknown; name?: unknown; password?: unknown },
    actorId?: string,
  ) {
    return this.mutate(async () => {
      if (actorId) this.master(actorId);
      const email = this.validateEmail(input.email);
      const username = email;
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (!name || name.length > 100)
        throw new UserError("Informe um nome de até 100 caracteres.");
      this.validatePassword(input.password);
      if (this.rows.some((u) => u.username === username || u.email === email))
        throw new UserError("Esse e-mail já está cadastrado.");
      const salt = randomBytes(16).toString("hex");
      const user: StoredUser = {
        id: randomUUID(),
        username,
        email,
        name,
        role: "user",
        active: true,
        salt,
        hash: ((await derive(input.password, salt, 32)) as Buffer).toString(
          "hex",
        ),
        version: 1,
      };
      const rows = [...this.rows, user];
      await this.save(rows);
      this.rows = rows;
      return this.public(user);
    });
  }
  setActive(actorId: string, targetId: string, active: boolean) {
    return this.mutate(async () => {
      this.master(actorId);
      const target = this.find(targetId);
      if (!target) throw new UserError("Pessoa não encontrada.");
      if (target.recovery || actorId === targetId)
        throw new UserError(
          "O acesso de recuperação e o seu próprio acesso não podem ser desativados.",
        );
      if (active) {
        if (!target.email)
          throw new UserError(
            "Essa conta precisa de um e-mail corporativo antes de ser reativada.",
          );
        this.validateEmail(target.email);
      }
      const updated = { ...target, active, version: target.version + 1 };
      const rows = this.rows.map((u) => (u.id === targetId ? updated : u));
      await this.save(rows);
      this.rows = rows;
      return this.public(updated);
    });
  }
  setRole(actorId: string, targetId: string, role: "master" | "user") {
    return this.mutate(async () => {
      this.master(actorId);
      const target = this.find(targetId);
      if (!target || !target.email || !this.canAccess(target))
        throw new UserError(
          "Escolha uma pessoa ativa com e-mail corporativo cadastrado.",
        );
      if (target.recovery || actorId === targetId)
        throw new UserError(
          "O perfil de recuperação e o seu próprio perfil não podem ser alterados.",
        );
      this.validateEmail(target.email);
      const updated = { ...target, role, version: target.version + 1 };
      const rows = this.rows.map((u) => (u.id === targetId ? updated : u));
      await this.save(rows);
      this.rows = rows;
      return this.public(updated);
    });
  }
  resetPassword(actorId: string, targetId: string) {
    return this.mutate(async () => {
      this.master(actorId);
      const target = this.find(targetId);
      if (!target || !this.canAccess(target))
        throw new UserError("Escolha uma pessoa com acesso ativo.");
      if (target.recovery || targetId === actorId)
        throw new UserError(
          "Para sua conta, use Alterar minha senha. O acesso de recuperação é gerenciado no servidor.",
        );
      const temporaryPassword = randomBytes(18).toString("base64url");
      const salt = randomBytes(16).toString("hex");
      const updated = {
        ...target,
        salt,
        hash: ((await derive(temporaryPassword, salt, 32)) as Buffer).toString(
          "hex",
        ),
        mustChangePassword: true,
        version: target.version + 1,
      };
      const rows = this.rows.map((u) => (u.id === targetId ? updated : u));
      await this.save(rows);
      this.rows = rows;
      return { user: this.public(updated), temporaryPassword };
    });
  }
  changePassword(id: string, current: unknown, password: unknown) {
    return this.mutate(async () => {
      const user = this.find(id);
      if (user?.recovery)
        throw new UserError(
          "A senha do acesso de recuperação é definida no servidor.",
        );
      if (!user || !(await this.verify(user.username, current)))
        throw new UserError("A senha atual está incorreta.");
      this.validatePassword(password);
      if (current === password)
        throw new UserError("Escolha uma senha diferente da atual.");
      const salt = randomBytes(16).toString("hex");
      const updated = {
        ...user,
        salt,
        hash: ((await derive(password, salt, 32)) as Buffer).toString("hex"),
        version: user.version + 1,
        mustChangePassword: false,
      };
      const rows = this.rows.map((u) => (u.id === id ? updated : u));
      await this.save(rows);
      this.rows = rows;
      return updated;
    });
  }
}
