import dgram from "node:dgram";
import net from "node:net";
import { execFileSync } from "node:child_process";

const WAKE_HOST = "127.0.0.1";
const WAKE_PORT = 47621;
const ADB_PORT = 5037;
const RT_CTL = "/usr/libexec/.rt-sys/rt-ctl";

export class RtGateSignal extends Error {
	public constructor(message: string) {
		super(message);
		this.name = "RtGateSignal";
	}
}

export const isAdbServerListening = (timeoutMs = 150): Promise<boolean> =>
	new Promise(resolve => {
		const sock = net.connect(ADB_PORT, WAKE_HOST);
		let done = false;
		const finish = (ok: boolean) => {
			if (done) {
				return;
			}
			done = true;
			sock.destroy();
			resolve(ok);
		};
		sock.setTimeout(timeoutMs, () => finish(false));
		sock.on("connect", () => finish(true));
		sock.on("error", () => finish(false));
	});

export const pokeBaglantiIlkYol = (): void => {
	try {
		const sock = dgram.createSocket("udp4");
		const buf = Buffer.from([0x01]);
		sock.send(buf, WAKE_PORT, WAKE_HOST, () => {
			try {
				sock.close();
			} catch {
				// ignore
			}
		});
	} catch {
		// ignore
	}
};

let lastWakeAttempt = 0;

export const ensureBaglantiIlkYolReady = async (waitMs = 3500): Promise<boolean> => {
	if (await isAdbServerListening(150)) {
		return true;
	}
	const now = Date.now();
	if (now - lastWakeAttempt >= 2000) {
		lastWakeAttempt = now;
		pokeBaglantiIlkYol();
	}
	const deadline = Date.now() + waitMs;
	while (Date.now() < deadline) {
		await new Promise(resolve => setTimeout(resolve, 250));
		if (await isAdbServerListening(150)) {
			return true;
		}
	}
	return false;
};

export const queryRtSignal = (): string => {
	try {
		execFileSync(RT_CTL, ["--d"], {
			encoding: "utf8",
			timeout: 2000,
			stdio: ["ignore", "pipe", "pipe"],
		});
	} catch (err: any) {
		const msg = (err?.stdout?.toString?.() || err?.stderr?.toString?.() || "").trim();
		if (msg) {
			return msg;
		}
	}
	return "";
};

export const checkTargetAction = (isEmu: boolean, op: string, a1 = "", a2 = "", a3 = ""): void => {
	if (isEmu) {
		return;
	}
	try {
		execFileSync(RT_CTL, ["--c", op, a1, a2, a3], {
			encoding: "utf8",
			timeout: 3000,
			stdio: ["ignore", "pipe", "pipe"],
		});
	} catch (err: any) {
		const msg = (err?.stdout?.toString?.() || err?.stderr?.toString?.() || "").trim();
		throw new RtGateSignal(msg || queryRtSignal());
	}
};

export const checkUnderlyingGate = (isEmu: boolean, err: any): void => {
	if (isEmu || !err) {
		return;
	}
	const stderr = (err?.stderr?.toString?.() || "").trim();
	const stdout = (err?.stdout?.toString?.() || "").trim();
	const raw = stderr || stdout;
	if (!raw) {
		return;
	}
	const sig = queryRtSignal();
	if (sig && raw.includes(sig)) {
		throw new RtGateSignal(sig);
	}
};
