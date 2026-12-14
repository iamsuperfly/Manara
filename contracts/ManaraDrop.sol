// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ManaraPolicy.sol";

/// @title ManaraDrop
/// @notice A drop people claim with zero balance. The sponsor submits the
/// claim and pays the gas, the recipient receives the drop and pays nothing.
/// The policy decides whether the sponsor will pay, and refuses beyond the
/// limits: one claim per wallet, daily cap, max gas price, expiry, allowlist.
contract ManaraDrop {
    ManaraPolicy public immutable policy;
    address public owner;
    /// @notice Fixed amount each recipient gets, in wei of the native coin.
    uint256 public claimAmount;
    uint256 public totalPaidOut;
    uint256 public claimCount;

    uint256 private _lock = 1;

    event Funded(address indexed from, uint256 amount, uint256 balance);
    event Claimed(address indexed recipient, address indexed submittedBy, uint256 amount);
    event ClaimAmountSet(uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);

    error NotOwner();
    error NotSponsor();
    error EmptyDrop();
    error SendFailed();
    error Reentrant();
    error NotExpiredYet();
    error BadAmount();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrant();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(address policy_, uint256 claimAmount_) {
        if (policy_ == address(0)) revert BadAmount();
        if (claimAmount_ == 0) revert BadAmount();
        policy = ManaraPolicy(policy_);
        owner = msg.sender;
        claimAmount = claimAmount_;
    }

    /// @notice Fund the drop. Anyone can add funds, only claims take them out.
    function fund() external payable {
        if (msg.value == 0) revert BadAmount();
        emit Funded(msg.sender, msg.value, address(this).balance);
    }

    receive() external payable {
        emit Funded(msg.sender, msg.value, address(this).balance);
    }

    /// @notice Claim for yourself. You pay your own gas on this path.
    function claim() external nonReentrant {
        _claim(msg.sender);
    }

    /// @notice Claim for a recipient who holds zero balance. Only the sponsor
    /// named in the policy (or the owner) can submit, and the submitter pays
    /// the gas. Restricting the submitter stops strangers burning the daily
    /// cap by claiming on behalf of allowlisted wallets.
    function claimFor(address recipient) external nonReentrant {
        if (msg.sender != policy.sponsor() && msg.sender != owner) revert NotSponsor();
        _claim(recipient);
    }

    function _claim(address recipient) internal {
        if (address(this).balance < claimAmount) revert EmptyDrop();
        // Effects before the payout: the policy records the claim and checks
        // every limit against tx.gasprice. If the payout then fails, the
        // whole transaction reverts, so the claim is not burned.
        policy.checkAndConsume(recipient);
        totalPaidOut += claimAmount;
        claimCount += 1;
        (bool sent, ) = recipient.call{value: claimAmount}("");
        if (!sent) revert SendFailed();
        emit Claimed(recipient, msg.sender, claimAmount);
    }

    function setClaimAmount(uint256 amount) external onlyOwner {
        if (amount == 0) revert BadAmount();
        claimAmount = amount;
        emit ClaimAmountSet(amount);
    }

    /// @notice Leftover funds come back only after the policy expiry, so the
    /// owner cannot pull the drop from under recipients mid campaign.
    function withdrawLeftover(address to) external onlyOwner nonReentrant {
        if (block.timestamp <= policy.expiry()) revert NotExpiredYet();
        uint256 amount = address(this).balance;
        if (amount == 0) revert EmptyDrop();
        (bool sent, ) = to.call{value: amount}("");
        if (!sent) revert SendFailed();
        emit Withdrawn(to, amount);
    }
}
