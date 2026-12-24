// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import {IPQVerifier, IERC7913SignatureVerifier} from "./IPQVerifier.sol";

/// @title PQLauncher — Montra Quantum Cat
/// @notice A launcher that only acts on an ML-DSA-44 (FIPS 204) signature.
///         No owner, no admin, no upgrade path. The ECDSA wallet that sends a
///         transaction only delivers it and pays gas; it cannot change a
///         single signed byte or the HYPE value.
/// @dev    Verifier: solidity-pqc 0.1.0 MLDSA44Verifier (unaudited research
///         code, vendoring ZKNox ETHDILITHIUM kernels) — same stack the
///         Base Quantum Cat proof site describes.
///         The signed digest commits to chain id, this contract, target,
///         calldata hash, HYPE value, deadline and a nonce, so a signature
///         cannot be replayed on another chain, contract or action.
contract PQLauncher {
    IPQVerifier public immutable verifier;
    /// @notice Montra LaunchFactory this launcher may call for the launch.
    address public immutable launchFactory;
    /// @notice Registered key pointer returned by verifier.register(publicKey).
    bytes public key;
    /// @notice keccak256 of the standard 1,312-byte ML-DSA-44 public key.
    bytes32 public immutable publicKeyHash;
    uint256 public nonce;
    bool public launched;

    event Launched(bytes32 indexed digest, bytes returnData);
    event Executed(address indexed target, uint256 value, bytes32 indexed digest);

    error BadSignature();
    error Expired();
    error AlreadyLaunched();
    error CallFailed(bytes returnData);
    error ZeroAddress();

    /// @param verifier_ deployed MLDSA44Verifier
    /// @param launchFactory_ Montra LaunchFactory on Elysium (from registry 0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7)
    /// @param publicKey standard ML-DSA-44 public key (1,312 bytes)
    constructor(IPQVerifier verifier_, address launchFactory_, bytes memory publicKey) {
        if (address(verifier_) == address(0) || launchFactory_ == address(0)) revert ZeroAddress();
        verifier = verifier_;
        launchFactory = launchFactory_;
        publicKeyHash = keccak256(publicKey);
        key = verifier_.register(publicKey);
    }

    receive() external payable {}

    /// @notice The exact digest the ML-DSA-44 key signs for an action.
    function digestFor(address target, bytes calldata data, uint256 value, uint256 deadline, uint256 nonce_)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(block.chainid, address(this), target, keccak256(data), value, deadline, nonce_));
    }

    /// @notice ERC-1271-style check used by the proof website.
    function isValidPQSignature(bytes32 digest, bytes calldata signature) external view returns (bool) {
        return verifier.verify(key, digest, signature) == IERC7913SignatureVerifier.verify.selector;
    }

    function _check(address target, bytes calldata data, uint256 value, uint256 deadline, bytes calldata signature)
        internal
        returns (bytes32 digest)
    {
        if (block.timestamp > deadline) revert Expired();
        digest = digestFor(target, data, value, deadline, nonce);
        if (verifier.verify(key, digest, signature) != IERC7913SignatureVerifier.verify.selector) {
            revert BadSignature();
        }
        nonce++;
    }

    /// @notice One signed launch: verify, then call Montra with the exact
    ///         signed calldata and HYPE value (native launch fee + dev buy).
    /// @dev    Send the ETH for `value` with this call (or pre-fund the launcher).
    function launch(bytes calldata launchCalldata, uint256 value, uint256 deadline, bytes calldata signature)
        external
        payable
        returns (bytes memory returnData)
    {
        if (launched) revert AlreadyLaunched();
        bytes32 digest = _check(launchFactory, launchCalldata, value, deadline, signature);
        launched = true;
        bool ok;
        (ok, returnData) = launchFactory.call{value: value}(launchCalldata);
        if (!ok) revert CallFailed(returnData);
        emit Launched(digest, returnData);
    }

    /// @notice After the launch, creator fees / first-buy tokens / ETH leave
    ///         only through a fresh ML-DSA-44 signature over every field.
    function execute(address target, uint256 value, bytes calldata data, uint256 deadline, bytes calldata signature)
        external
        payable
        returns (bytes memory returnData)
    {
        if (target == address(0)) revert ZeroAddress();
        bytes32 digest = _check(target, data, value, deadline, signature);
        bool ok;
        (ok, returnData) = target.call{value: value}(data);
        if (!ok) revert CallFailed(returnData);
        emit Executed(target, value, digest);
    }
}
