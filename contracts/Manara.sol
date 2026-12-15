// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ISponsor {
    struct Call {
        address to;
        uint256 value;
        bytes data;
    }

    struct PaymentContext {
        uint256 chainId;
        address sender;
        uint64 nonce;
        uint64 gasLimit;
        uint256 maxFeePerGas;
        uint256 effectivePriorityFeePerGas;
        Call[] calls;
        bytes payerData;
    }

    function willPay(PaymentContext calldata ctx) external returns (bool);
}

interface ISponsorRegistry {
    function lock() external payable;
    function setMaxGasPrice(uint256 cap) external;
    function withdraw(uint256 amount) external;
    function claim() external;
    function lockedBalanceOf(address payer) external view returns (uint256);
    function maxGasPriceOf(address payer) external view returns (uint256);
}

/// @title Manara
/// @notice A willPay sponsor policy for Pharos sponsored transactions.
/// A sponsor locks funds in SponsorRegistry, sets per wallet limits here,
/// and users send transactions with Manara as payer. Gas is paid from the
/// locked balance only when willPay approves. Quota is written per sender,
/// so sponsored transactions from different wallets never serialise.
contract Manara is ISponsor {
    uint8 public constant OK = 0;
    uint8 public constant NOT_SPONSORING = 1;
    uint8 public constant SENDER_MISMATCH = 2;
    uint8 public constant WRONG_CHAIN = 3;
    uint8 public constant GAS_PRICE_TOO_HIGH = 4;
    uint8 public constant GAS_LIMIT_TOO_HIGH = 5;
    uint8 public constant TARGET_NOT_ALLOWED = 6;
    uint8 public constant COUNT_LIMIT = 7;
    uint8 public constant BUDGET_LIMIT = 8;
    uint8 public constant NO_CALLS = 9;

    ISponsorRegistry public immutable registry;
    address public owner;
    bool public sponsoring;

    uint64 public maxCountPerSender;
    uint256 public maxBudgetPerSender;
    uint256 public maxGasPrice;
    uint64 public maxGasLimit;
    bool public targetsRestricted;

    mapping(address => uint64) public usedCount;
    mapping(address => uint256) public usedBudget;
    mapping(address => bool) public allowedTarget;

    event Sponsored(address indexed sender, uint64 nonce, uint256 reservedWei);
    event ConfigSet(uint64 maxCountPerSender, uint256 maxBudgetPerSender, uint256 maxGasPrice, uint64 maxGasLimit, bool targetsRestricted);
    event TargetSet(address indexed target, bool allowed);
    event SponsoringSet(bool sponsoring);
    event Funded(address indexed from, uint256 amount);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotOwner();
    error ZeroAddress();
    error BadConfig();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(
        address registry_,
        uint64 maxCountPerSender_,
        uint256 maxBudgetPerSender_,
        uint256 maxGasPrice_,
        uint64 maxGasLimit_
    ) {
        if (registry_ == address(0)) revert ZeroAddress();
        if (maxGasPrice_ == 0 || maxGasLimit_ == 0) revert BadConfig();
        registry = ISponsorRegistry(registry_);
        owner = msg.sender;
        sponsoring = true;
        maxCountPerSender = maxCountPerSender_;
        maxBudgetPerSender = maxBudgetPerSender_;
        maxGasPrice = maxGasPrice_;
        maxGasLimit = maxGasLimit_;
        emit ConfigSet(maxCountPerSender_, maxBudgetPerSender_, maxGasPrice_, maxGasLimit_, false);
    }

    /// @notice Why Manara would or would not pay, without spending quota.
    /// Builders call this before sending, so a decline never costs a nonce.
    function explain(PaymentContext calldata ctx) public view returns (uint8 reason, uint256 reservedWei) {
        if (!sponsoring) return (NOT_SPONSORING, 0);
        if (ctx.sender != msg.sender) return (SENDER_MISMATCH, 0);
        if (ctx.chainId != block.chainid) return (WRONG_CHAIN, 0);
        if (ctx.calls.length == 0) return (NO_CALLS, 0);
        if (ctx.maxFeePerGas > maxGasPrice) return (GAS_PRICE_TOO_HIGH, 0);
        if (ctx.gasLimit > maxGasLimit) return (GAS_LIMIT_TOO_HIGH, 0);
        if (targetsRestricted) {
            for (uint256 i = 0; i < ctx.calls.length; i++) {
                if (!allowedTarget[ctx.calls[i].to]) return (TARGET_NOT_ALLOWED, 0);
            }
        }
        if (maxCountPerSender != 0 && usedCount[msg.sender] + 1 > maxCountPerSender) {
            return (COUNT_LIMIT, 0);
        }
        reservedWei = uint256(ctx.gasLimit) * ctx.maxFeePerGas;
        if (maxBudgetPerSender != 0 && usedBudget[msg.sender] + reservedWei > maxBudgetPerSender) {
            return (BUDGET_LIMIT, 0);
        }
        return (OK, reservedWei);
    }

    /// @notice Called by the node for sponsored transactions naming Manara
    /// as payer. Writes are kept only when this returns true, so quota is
    /// charged exactly when Manara agrees to pay, even if the target later
    /// reverts. Declines return false, never revert.
    function willPay(PaymentContext calldata ctx) external override returns (bool) {
        (uint8 reason, uint256 reservedWei) = explain(ctx);
        if (reason != OK) return false;
        usedCount[msg.sender] += 1;
        usedBudget[msg.sender] += reservedWei;
        emit Sponsored(msg.sender, ctx.nonce, reservedWei);
        return true;
    }

    function remainingCount(address sender) external view returns (uint64) {
        if (maxCountPerSender == 0) return type(uint64).max;
        uint64 used = usedCount[sender];
        return used >= maxCountPerSender ? 0 : maxCountPerSender - used;
    }

    function remainingBudget(address sender) external view returns (uint256) {
        if (maxBudgetPerSender == 0) return type(uint256).max;
        uint256 used = usedBudget[sender];
        return used >= maxBudgetPerSender ? 0 : maxBudgetPerSender - used;
    }

    /// @notice Lock funds in SponsorRegistry under Manara as payer.
    function fund() external payable {
        registry.lock{value: msg.value}();
        emit Funded(msg.sender, msg.value);
    }

    function lockedBalance() external view returns (uint256) {
        return registry.lockedBalanceOf(address(this));
    }

    function setRegistryCap(uint256 cap) external onlyOwner {
        registry.setMaxGasPrice(cap);
    }

    function requestWithdraw(uint256 amount) external onlyOwner {
        registry.withdraw(amount);
    }

    function claimWithdrawn() external onlyOwner {
        registry.claim();
        (bool ok, ) = payable(owner).call{value: address(this).balance}("");
        require(ok, "transfer failed");
    }

    function setConfig(
        uint64 maxCountPerSender_,
        uint256 maxBudgetPerSender_,
        uint256 maxGasPrice_,
        uint64 maxGasLimit_,
        bool targetsRestricted_
    ) external onlyOwner {
        if (maxGasPrice_ == 0 || maxGasLimit_ == 0) revert BadConfig();
        maxCountPerSender = maxCountPerSender_;
        maxBudgetPerSender = maxBudgetPerSender_;
        maxGasPrice = maxGasPrice_;
        maxGasLimit = maxGasLimit_;
        targetsRestricted = targetsRestricted_;
        emit ConfigSet(maxCountPerSender_, maxBudgetPerSender_, maxGasPrice_, maxGasLimit_, targetsRestricted_);
    }

    function setTarget(address target, bool allowed) external onlyOwner {
        allowedTarget[target] = allowed;
        emit TargetSet(target, allowed);
    }

    function setSponsoring(bool sponsoring_) external onlyOwner {
        sponsoring = sponsoring_;
        emit SponsoringSet(sponsoring_);
    }

    function transferOwnership(address to) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, to);
        owner = to;
    }

    receive() external payable {}
}
