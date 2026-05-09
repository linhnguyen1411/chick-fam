import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());
const outputDir = path.join(root, "abi");
const targets = [
  { artifact: path.join(root, "artifacts", "contracts", "FarmToken.sol", "FarmToken.json"), output: "FarmToken.json" },
  { artifact: path.join(root, "artifacts", "contracts", "ChickenNFT.sol", "ChickenNFT.json"), output: "ChickenNFT.json" },
];

function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  for (const target of targets) {
    if (!fs.existsSync(target.artifact)) {
      throw new Error(`Artifact not found: ${target.artifact}. Run \`pnpm compile\` first.`);
    }
    const artifact = JSON.parse(fs.readFileSync(target.artifact, "utf8"));
    if (!artifact.abi) {
      throw new Error(`Invalid artifact, missing abi: ${target.artifact}`);
    }
    const outputPath = path.join(outputDir, target.output);
    fs.writeFileSync(outputPath, JSON.stringify(artifact.abi, null, 2));
    console.log(`ABI exported to ${outputPath}`);
  }
}

main();

