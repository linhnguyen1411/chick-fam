// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/security/Pausable.sol";

contract FarmToken is ERC20, ERC20Burnable, Ownable, Pausable {
    uint256 public constant MAX_SUPPLY = 100_000_000 * 10 ** 18;
    uint256 public constant ANNUAL_RELEASE_CAP = 20_000_000 * 10 ** 18;
    uint256 public constant YEAR_IN_SECONDS = 365 days;

    uint256 public totalMintedThisYear;
    uint256 public yearStartTimestamp;

    mapping(address => bool) public minterRole;

    event TokenMinted(address indexed to, uint256 amount, string reason);
    event MinterUpdated(address indexed minter, bool status);

    error NotMinter();
    error MaxSupplyExceeded();
    error AnnualCapExceeded();
    error InvalidBatchInput();

    modifier onlyMinter() {
        if (!minterRole[msg.sender]) revert NotMinter();
        _;
    }

    constructor(address initialOwner) ERC20("Farm Token", "FTK") Ownable() {
        transferOwnership(initialOwner);
        yearStartTimestamp = block.timestamp;
        minterRole[initialOwner] = true;
        emit MinterUpdated(initialOwner, true);
    }

    function mint(address to, uint256 amount) external onlyMinter whenNotPaused {
        _resetAnnualWindowIfNeeded();
        _enforceMintCaps(amount);
        totalMintedThisYear += amount;
        _mint(to, amount);
        emit TokenMinted(to, amount, "mint");
    }

    function batchMint(address[] calldata tos, uint256[] calldata amounts) external onlyMinter whenNotPaused {
        if (tos.length == 0 || tos.length != amounts.length) revert InvalidBatchInput();

        _resetAnnualWindowIfNeeded();

        uint256 totalAmount = 0;
        uint256 length = tos.length;
        for (uint256 i = 0; i < length; ) {
            totalAmount += amounts[i];
            unchecked {
                ++i;
            }
        }

        _enforceMintCaps(totalAmount);
        totalMintedThisYear += totalAmount;

        for (uint256 i = 0; i < length; ) {
            _mint(tos[i], amounts[i]);
            unchecked {
                ++i;
            }
        }
        emit TokenMinted(address(0), totalAmount, "batch_mint");
    }

    function setMinter(address minter, bool status) external onlyOwner {
        minterRole[minter] = status;
        emit MinterUpdated(minter, status);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function _beforeTokenTransfer(address from, address to, uint256 amount) internal override whenNotPaused {
        super._beforeTokenTransfer(from, to, amount);
    }

    function _resetAnnualWindowIfNeeded() internal {
        if (block.timestamp >= yearStartTimestamp + YEAR_IN_SECONDS) {
            yearStartTimestamp = block.timestamp;
            totalMintedThisYear = 0;
        }
    }

    function _enforceMintCaps(uint256 amount) internal view {
        if (totalSupply() + amount > MAX_SUPPLY) revert MaxSupplyExceeded();
        if (totalMintedThisYear + amount > ANNUAL_RELEASE_CAP) revert AnnualCapExceeded();
    }
}

