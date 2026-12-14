// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../ManaraDrop.sol";

/// Test only. Tries to claim again from inside the payout.
contract ReentrantClaimer {
    ManaraDrop public drop;
    bool public tried;

    constructor(address drop_) {
        drop = ManaraDrop(payable(drop_));
    }

    function attack() external {
        drop.claim();
    }

    receive() external payable {
        if (!tried) {
            tried = true;
            try drop.claim() {} catch {}
        }
    }
}
