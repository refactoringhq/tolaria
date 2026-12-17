import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";

// The load smoke used to start Vite on a fixed port; when that port was taken on the
// runner, every lane still ran against a server that never started (CircleCI, TOL-596).

async function holdPort(port) {
	const server = createServer((socket) => socket.destroy());
	server.listen(port, "127.0.0.1");
	await once(server, "listening");
	return server;
}

// Async, so the port holder in this process keeps dropping connections while the script runs.
async function runLoadSmoke(env) {
	const child = spawn("bash", ["scripts/playwright-load-smoke.sh", "1"], {
		timeout: 120_000,
		env: {
			...process.env,
			LOAD_SMOKE_STRESS: "0",
			LOAD_SMOKE_WARM: "0",
			LOAD_SMOKE_CONCURRENCY: "1",
			LOAD_SMOKE_FILES: "tests/smoke/missing-load-smoke-target.spec.ts",
			...env,
		},
	});
	let output = "";
	child.stdout.on("data", (chunk) => {
		output += chunk;
	});
	child.stderr.on("data", (chunk) => {
		output += chunk;
	});
	const [status] = await once(child, "close");
	return { status, output };
}

test("a try whose server cannot start fails without running lanes", async () => {
	const blocker = await holdPort(0);
	const { port } = blocker.address();
	try {
		const { status, output } = await runLoadSmoke({
			LOAD_SMOKE_PORT: String(port),
		});

		assert.notEqual(status, 0);
		assert.match(output, /server did not start/);
		assert.doesNotMatch(output, /lane 1 failed/);
	} finally {
		blocker.close();
	}
});

test("the default port moves past a port that is already taken", async () => {
	const blocker = await holdPort(41790);
	try {
		const { output } = await runLoadSmoke({ LOAD_SMOKE_PORT: "" });

		assert.doesNotMatch(output, /server did not start/);
		assert.match(output, /\[load-smoke\] server on port \d+/);
		assert.doesNotMatch(output, /server on port 41790\b/);
	} finally {
		blocker.close();
	}
});
