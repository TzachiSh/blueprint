// Runs a command in a network of its own, where only these ports of this computer are. A browser breaks off what it asks for
// when a network comes or goes (ERR_NETWORK_CHANGED), and every container that starts or stops here is one.
// Usage: node scripts/alone.mjs <folder for the sockets> <port,port> <command> [args]
import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import { pipeline } from "node:stream";

const [folder, ports, ...command] = process.argv.slice(2);
const isIn = process.env.ALONE === folder;
for (const port of ports.split(",")) {
  const [here, there] = [{ host: "127.0.0.1", port }, { path: `${folder}/${port}` }];
  const [from, to] = isIn ? [here, there] : [there, here];
  await once(createServer((one) => pipeline(one, connect(to), one, () => {})).listen(from), "listening");
}
const inside = ["unshare", "--net", "--map-root-user", "sh", "-c", 'ip link set lo up && exec "$@"', "sh", ...process.argv];
const [run, ...args] = isIn ? command : inside;
const [code] = await once(spawn(run, args, { stdio: "inherit", env: { ...process.env, ALONE: folder } }), "exit");
process.exit(code ?? 1);
