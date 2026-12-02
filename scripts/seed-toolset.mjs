/**
 * 预拉 electron-builder 的 Windows 工具集二进制到本机缓存。
 *
 * GitHub Release CDN（20.205.x.x）在本机网络下直连超时，所以走 npmmirror：
 * ELECTRON_BUILDER_BINARIES_MIRROR。这里故意调用 app-builder-lib 自己的
 * binDownload.getBinFromUrl —— 缓存目录名里的 hash 后缀由它内部算，
 * 自己手算容易错，用官方代码就不会错。
 *
 * 用法：node scripts/seed-toolset.mjs [winCodeSign|nsis|all]
 */

const mirror = "https://registry.npmmirror.com/-/binary/electron-builder-binaries/";
process.env.ELECTRON_BUILDER_BINARIES_MIRROR = mirror;

const require = (await import("node:module")).createRequire(import.meta.url);
const { getBinFromUrl } = require("E:/percho-main/node_modules/app-builder-lib/out/binDownload.js");

const JOBS = {
	winCodeSign: {
		releaseName: "winCodeSign-2.6.0",
		file: "winCodeSign-2.6.0.7z",
		checksum: "cdaec7154dda7cc31f88d886e2489379a0625a737d610b5ae7f62a12f16743a4",
	},
	nsis: {
		releaseName: "nsis-3.0.4.1",
		file: "nsis-3.0.4.1.7z",
		checksum: "9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa",
	},
	nsisResources: {
		releaseName: "nsis-resources-3.4.1",
		file: "nsis-resources-3.4.1.7z",
		checksum: "593a9a92ef958321293ac6a2ee61e64bf1bd543142a5bd6b3d310709cc924103",
	},
};

const which = process.argv[2] || "winCodeSign";
const names = which === "all" ? Object.keys(JOBS) : [which];
if (!names.length || (which !== "all" && !JOBS[which])) {
	console.error(`未知工具集：${which}（可选 ${Object.keys(JOBS).join(", ")}, all）`);
	process.exit(1);
}

for (const name of names) {
	const { releaseName, file, checksum } = JOBS[name];
	console.log(`→ ${name}: ${mirror}${releaseName}/${file}`);
	const dir = await getBinFromUrl(releaseName, file, checksum);
	console.log(`  ✓ ${dir}`);
}
