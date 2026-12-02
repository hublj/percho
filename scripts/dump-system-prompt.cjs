const fs = require("fs");
const trace = process.argv[2];
const lines = fs.readFileSync(trace, "utf8").split("\n").filter(Boolean);
let msg = null;
for (const line of lines) {
	let o;
	try {
		o = JSON.parse(line);
	} catch {
		continue;
	}
	if (o.message && o.message.role === "system") {
		msg = o.message;
		break;
	}
}
if (!msg) {
	console.log("NO_SYSTEM_MSG");
	process.exit(0);
}
console.log("message keys: " + JSON.stringify(Object.keys(msg)));
if (msg.sections) {
	console.log("=== SECTIONS (渲染后的真实分节) ===");
	for (const [k, v] of Object.entries(msg.sections)) {
		const t = typeof v === "string" ? v : JSON.stringify(v);
		console.log(`  [${k}]  ${t.length} chars  head="${t.slice(0, 70).replace(/\s+/g, " ")}"`);
	}
}
const content =
	typeof msg.content === "string"
		? msg.content
		: Array.isArray(msg.content)
			? msg.content
					.map((b) => (typeof b === "string" ? b : (b && (b.text || b.content)) || JSON.stringify(b)))
					.join("")
			: JSON.stringify(msg.content);
console.log("\nCONTENT_TOTAL_LEN=" + content.length);
console.log("\n===HEAD 500===");
console.log(content.slice(0, 500));
console.log("\n===MARKERS===");
for (const s of ["<tools>", "<rules>", "<docs>", "<addendum>", "<project_context>", "<skills>", "<cwd>"]) {
	const i = content.indexOf(s);
	console.log((i >= 0 ? "  YES " : "  NO  ") + s + (i >= 0 ? "  @" + i : ""));
}
console.log("\n===TAIL 300===");
console.log(content.slice(-300));
