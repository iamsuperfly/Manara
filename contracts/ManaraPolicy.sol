// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ManaraPolicy
/// @notice The gatekeeper for Manara. A sponsor pays the gas, this policy
/// decides when the sponsor will pay, and it refuses beyond the limits.
/// @dev No official willPay interface was found in the public Pharos docs
/// checked on 14 Dec 2026, so this is a clear willPay style interface:
/// any sponsor integration can call willPay(user, gasPrice) before paying,
/// and an authorised drop calls checkAndConsume(user) to record the claim.
/// The limits live onchain, so quota protection can be checked by anyone.
contract ManaraPolicy {
    // Reason codes returned by willPay. 0 means the sponsor will pay.
    uint8 public constant OK = 0;
    uint8 public constant NOT_ACTIVE = 1;
    uint8 public constant EXPIRED = 2;
    uint8 public constant GAS_PRICE_TOO_HIGH = 3;
    uint8 public constant NOT_ALLOWLISTED = 4;
    uint8 public constant ALREADY_CLAIMED = 5;
    uint8 public constant DAILY_CAP_REACHED = 6;

    address public owner;
    /// @notice Who pays the gas. Set from config, never hardcoded, so the
    /// address pack from Pharos plugs in with one setSponsor call.
    address public sponsor;
    bool public active;
    bool public allowlistEnabled;
    /// @notice Max sponsored claims per UTC day, across every drop that
    /// shares this policy. Sharing one policy stops cap bypass by
    /// splitting claims over many drops.
    uint256 public dailyCap;
    /// @notice Sponsor refuses when the gas price is above this, in wei.
    uint256 public maxGasPrice;
    /// @notice Unix time after which the sponsor stops paying.
    uint256 public expiry;

    mapping(address => bool) public allowlisted;
    mapping(address => bool) public hasClaimed;
    /// @notice Drops allowed to record a claim against this policy.
    mapping(address => bool) public authorisedCallers;
    /// @notice Sponsored claims per UTC day number (timestamp / 1 days).
    mapping(uint256 => uint256) public claimsOnDay;
    uint256 public totalSponsored;

    event SponsorSet(address indexed sponsor);
    event ConfigSet(uint256 dailyCap, uint256 maxGasPrice, uint256 expiry, bool allowlistEnabled);
    event ActiveSet(bool active);
    event AllowlistSet(address indexed user, bool allowed);
    event CallerSet(address indexed caller, bool authorised);
    event Sponsored(address indexed user, address indexed sponsor, uint256 day, uint256 claimsToday);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotOwner();
    error NotAuthorisedCaller();
    error Refused(uint8 reason);
    error ZeroAddress();
    error BadConfig();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(
        address sponsor_,
        uint256 dailyCap_,
        uint256 maxGasPrice_,
        uint256 expiry_,
        bool allowlistEnabled_
    ) {
        if (sponsor_ == address(0)) revert ZeroAddress();
        if (dailyCap_ == 0 || maxGasPrice_ == 0 || expiry_ <= block.timestamp) revert BadConfig();
        owner = msg.sender;
        sponsor = sponsor_;
        dailyCap = dailyCap_;
        maxGasPrice = maxGasPrice_;
        expiry = expiry_;
        allowlistEnabled = allowlistEnabled_;
        active = true;
        emit SponsorSet(sponsor_);
        emit ConfigSet(dailyCap_, maxGasPrice_, expiry_, allowlistEnabled_);
    }

    function today() public view returns (uint256) {
        return block.timestamp / 1 days;
    }

    function claimsToday() public view returns (uint256) {
        return claimsOnDay[today()];
    }

    /// @notice Will the sponsor pay for this user at this gas price?
    /// @return ok True only when every limit passes.
    /// @return reason 0 when ok, otherwise one of the reason codes above.
    function willPay(address user, uint256 gasPrice) public view returns (bool ok, uint8 reason) {
        if (!active) return (false, NOT_ACTIVE);
        if (block.timestamp > expiry) return (false, EXPIRED);
        if (gasPrice > maxGasPrice) return (false, GAS_PRICE_TOO_HIGH);
        if (allowlistEnabled && !allowlisted[user]) return (false, NOT_ALLOWLISTED);
        if (hasClaimed[user]) return (false, ALREADY_CLAIMED);
        if (claimsOnDay[today()] >= dailyCap) return (false, DAILY_CAP_REACHED);
        return (true, OK);
    }

    /// @notice Record one sponsored claim. Only an authorised drop can call
    /// this, so nobody can burn another wallet's one claim by calling the
    /// policy directly. Checks tx.gasprice, the price actually being paid.
    function checkAndConsume(address user) external returns (bool) {
        if (!authorisedCallers[msg.sender]) revert NotAuthorisedCaller();
        (bool ok, uint8 reason) = willPay(user, tx.gasprice);
        if (!ok) revert Refused(reason);
        hasClaimed[user] = true;
        uint256 day = today();
        claimsOnDay[day] += 1;
        totalSponsored += 1;
        emit Sponsored(user, sponsor, day, claimsOnDay[day]);
        return true;
    }

    // Owner controls. The owner can change limits and the sponsor, and can
    // pause. The owner cannot un-claim a wallet or raise past claims, and
    // every change is an onchain event anyone can see.
    function setSponsor(address sponsor_) external onlyOwner {
        if (sponsor_ == address(0)) revert ZeroAddress();
        sponsor = sponsor_;
        emit SponsorSet(sponsor_);
    }

    function setConfig(
        uint256 dailyCap_,
        uint256 maxGasPrice_,
        uint256 expiry_,
        bool allowlistEnabled_
    ) external onlyOwner {
        if (dailyCap_ == 0 || maxGasPrice_ == 0) revert BadConfig();
        dailyCap = dailyCap_;
        maxGasPrice = maxGasPrice_;
        expiry = expiry_;
        allowlistEnabled = allowlistEnabled_;
        emit ConfigSet(dailyCap_, maxGasPrice_, expiry_, allowlistEnabled_);
    }

    function setActive(bool active_) external onlyOwner {
        active = active_;
        emit ActiveSet(active_);
    }

    function setAllowlisted(address user, bool allowed) external onlyOwner {
        allowlisted[user] = allowed;
        emit AllowlistSet(user, allowed);
    }

    function setAllowlistBatch(address[] calldata users, bool allowed) external onlyOwner {
        for (uint256 i = 0; i < users.length; i++) {
            allowlisted[users[i]] = allowed;
            emit AllowlistSet(users[i], allowed);
        }
    }

    function setCaller(address caller, bool authorised) external onlyOwner {
        if (caller == address(0)) revert ZeroAddress();
        authorisedCallers[caller] = authorised;
        emit CallerSet(caller, authorised);
    }

    function transferOwnership(address to) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, to);
        owner = to;
    }
}
