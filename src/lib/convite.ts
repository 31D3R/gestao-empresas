import { createHash, randomBytes } from "crypto";

/** Código do link de autorização: 256 bits aleatórios. No banco fica só o hash. */
export const novoCodigo = () => randomBytes(32).toString("base64url");
export const hashCodigo = (c: string) => createHash("sha256").update(`convite:${c}`).digest("hex");
export const DIAS_CONVITE = 7;
