import { ethers, network, run } from "hardhat";

async function main() {
  if (network.name !== "sepolia") {
    throw new Error("Use --network sepolia for this deploy script.");
  }

  const [deployer] = await ethers.getSigners();
  console.log(`Deploying FarmToken with ${deployer.address}`);

  const farmToken = await ethers.deployContract("FarmToken", [deployer.address]);
  await farmToken.waitForDeployment();

  const deployedAddress = await farmToken.getAddress();
  console.log(`FarmToken deployed at: ${deployedAddress}`);

  // Optional auto-verify (requires ETHERSCAN_API_KEY)
  if (process.env.AUTO_VERIFY_ON_DEPLOY === "true") {
    console.log("Waiting confirmations before verify...");
    await farmToken.deploymentTransaction()?.wait(6);
    await run("verify:verify", {
      address: deployedAddress,
      constructorArguments: [deployer.address],
    });
    console.log("Verification completed.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

