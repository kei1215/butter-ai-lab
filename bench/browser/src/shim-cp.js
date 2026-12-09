// Browser stand-in for node:child_process: not used by Butter vs Butter
export function spawnSync() { throw Error("no child processes in the browser"); }
export default { spawnSync };
