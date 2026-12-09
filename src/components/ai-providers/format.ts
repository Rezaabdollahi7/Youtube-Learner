import { toFaDigits } from "@/lib/utils/digits";

export const seconds = (ms: number | null | undefined) => (ms === null || ms === undefined ? "—" : `${toFaDigits((ms / 1000).toFixed(1))} ث`);
export const percent = (r: number | null | undefined) => (r === null || r === undefined ? "—" : `${toFaDigits(Math.round(r * 100))}٪`);
export const num = (n: number) => toFaDigits(n);
