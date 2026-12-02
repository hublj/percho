const fs = require("fs");
const trace = process.argv[2];
const lines = fs.readFileSync(trace, "utf8").split("\n").filter(Boolean);
console.log("total lines: " + lines.length);
for (let i = 0; i < Math.min(4, lines.length); i++) {
	let o;
	try {
		o = JSON.parse(lines[i]);
	} catch {
		console.log("line " + (i + 1) + " RAW: " + lines[i].slice(0, 200));
		continue;
	}
	const keys = Object.keys(o);
	console.log("line " + (i + 1) + " keys=" + JSON.stringify(keys));
	const nested = o.message ? Object.keys(o.message) : null;
	if (nested) console.log("   .message keys=" + JSON.stringify(nested));
	if (o.type) console.log("   type=" + o.type + "  role=" + (o.message && o.message.role || o.role));
}
// 统计 role 分布
const roles = {};
for (const line of lines) {
	let o;
	try {
		o = JSON.parse(line);
	} catch {
		continue;
	}
	const r = (o.message && o.message.role) || o.role || o.type || "?";
	roles[r] = (roles[r] || 0) + 1;
}
console.log("role/type distribution: " + JSON.stringify(roles));
