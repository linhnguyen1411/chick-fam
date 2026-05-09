// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract ChickenNFT is ERC721, ERC721Enumerable, Ownable {
    struct ChickenData {
        uint256 tokenId;
        string farmId;
        uint8 tier; // 1=Bronze, 2=Silver, 3=Gold, 4=Diamond
        uint256 birthTimestamp;
        uint256 healthScore; // 0-100
        uint256 stepCount; // lifetime steps
        bool isRedeemed;
        string physicalChipId; // RFID/UWB
    }

    mapping(uint256 => ChickenData) private _chickens;
    mapping(uint256 => string) private _metadataURI;

    mapping(address => bool) public minterRole;
    mapping(address => bool) public oracleRole;

    event ChickenMinted(
        uint256 indexed tokenId,
        address indexed to,
        string farmId,
        uint8 tier,
        string physicalChipId,
        string metadataURI
    );
    event HealthScoreUpdated(uint256 indexed tokenId, uint256 score, uint256 timestamp);
    event StepsUpdated(uint256 indexed tokenId, uint256 totalSteps, uint256 addedSteps, uint256 timestamp);
    event ChickenRedeemed(uint256 indexed tokenId, address indexed owner, uint256 timestamp);
    event MinterUpdated(address indexed minter, bool status);
    event OracleUpdated(address indexed oracle, bool status);
    event MetadataUpdated(uint256 indexed tokenId, string metadataURI);

    error NotMinter();
    error NotOracle();
    error InvalidTier();
    error InvalidHealthScore();
    error TokenNotFound();
    error TokenAlreadyExists();
    error AlreadyRedeemed();
    error InvalidTokenId();
    error NotTokenOwner();

    modifier onlyMinter() {
        if (!minterRole[msg.sender]) revert NotMinter();
        _;
    }

    modifier onlyOracle() {
        if (!oracleRole[msg.sender]) revert NotOracle();
        _;
    }

    constructor(address initialOwner) ERC721("Farm Chicken NFT", "FCN") Ownable() {
        transferOwnership(initialOwner);
        minterRole[initialOwner] = true;
        oracleRole[initialOwner] = true;
        emit MinterUpdated(initialOwner, true);
        emit OracleUpdated(initialOwner, true);
    }

    function mintChicken(address to, ChickenData calldata data, string calldata uri) external onlyMinter {
        if (data.tokenId == 0) revert InvalidTokenId();
        if (data.tier < 1 || data.tier > 4) revert InvalidTier();
        if (data.healthScore > 100) revert InvalidHealthScore();
        if (_exists(data.tokenId)) revert TokenAlreadyExists();

        _safeMint(to, data.tokenId);

        _chickens[data.tokenId] = ChickenData({
            tokenId: data.tokenId,
            farmId: data.farmId,
            tier: data.tier,
            birthTimestamp: data.birthTimestamp,
            healthScore: data.healthScore,
            stepCount: data.stepCount,
            isRedeemed: data.isRedeemed,
            physicalChipId: data.physicalChipId
        });
        _metadataURI[data.tokenId] = uri;

        emit ChickenMinted(data.tokenId, to, data.farmId, data.tier, data.physicalChipId, uri);
    }

    function updateHealthScore(uint256 tokenId, uint256 score) external onlyOracle {
        if (!_exists(tokenId)) revert TokenNotFound();
        if (score > 100) revert InvalidHealthScore();
        _chickens[tokenId].healthScore = score;
        emit HealthScoreUpdated(tokenId, score, block.timestamp);
    }

    function updateSteps(uint256 tokenId, uint256 steps) external onlyOracle {
        if (!_exists(tokenId)) revert TokenNotFound();
        _chickens[tokenId].stepCount += steps;
        emit StepsUpdated(tokenId, _chickens[tokenId].stepCount, steps, block.timestamp);
    }

    function redeemChicken(uint256 tokenId) external {
        if (!_exists(tokenId)) revert TokenNotFound();
        if (ownerOf(tokenId) != msg.sender) revert NotTokenOwner();
        if (_chickens[tokenId].isRedeemed) revert AlreadyRedeemed();

        _chickens[tokenId].isRedeemed = true;
        emit ChickenRedeemed(tokenId, msg.sender, block.timestamp);
    }

    function setMinter(address minter, bool status) external onlyOwner {
        minterRole[minter] = status;
        emit MinterUpdated(minter, status);
    }

    function setOracle(address oracle, bool status) external onlyOwner {
        oracleRole[oracle] = status;
        emit OracleUpdated(oracle, status);
    }

    function setMetadataURI(uint256 tokenId, string calldata uri) external onlyOracle {
        if (!_exists(tokenId)) revert TokenNotFound();
        _metadataURI[tokenId] = uri;
        emit MetadataUpdated(tokenId, uri);
    }

    function getChickenHistory(uint256 tokenId) external view returns (ChickenData memory) {
        if (!_exists(tokenId)) revert TokenNotFound();
        return _chickens[tokenId];
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        if (!_exists(tokenId)) revert TokenNotFound();
        return _metadataURI[tokenId];
    }

    function tokensByOwner(address owner) external view returns (uint256[] memory) {
        uint256 balance = balanceOf(owner);
        uint256[] memory tokenIds = new uint256[](balance);
        for (uint256 i = 0; i < balance; ) {
            tokenIds[i] = tokenOfOwnerByIndex(owner, i);
            unchecked {
                ++i;
            }
        }
        return tokenIds;
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC721Enumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 firstTokenId,
        uint256 batchSize
    ) internal override(ERC721, ERC721Enumerable) {
        super._beforeTokenTransfer(from, to, firstTokenId, batchSize);
    }
}

