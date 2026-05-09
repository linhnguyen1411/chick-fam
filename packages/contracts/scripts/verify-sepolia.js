import { run } from "hardhat";

async function main() {
  const address = process.env.FARM_TOKEN_ADDRESS;
  const ownerAddress = process.env.FARM_TOKEN_OWNER_ADDRESS;

  if (!address || !ownerAddress) {
    throw new Error("Missing FARM_TOKEN_ADDRESS or FARM_TOKEN_OWNER_ADDRESS in env.");
  }

  await run("verify:verify", {
    address,
    constructorArguments: [ownerAddress],
  });

  console.log(`Verified FarmToken at ${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

