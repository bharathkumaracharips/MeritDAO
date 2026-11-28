"use client";

import { useState, type FormEvent } from "react";
import {
  useAccount,
  useBalance,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, parseAbi, parseEther } from "viem";
import { ArrowRight, Landmark } from "lucide-react";
import { protocolConfig } from "@/lib/config";

const treasuryAbi = parseAbi([
  "function depositETH() external payable",
]);

function shortenHex(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

export default function TreasuryPage() {
  const [amountEth, setAmountEth] = useState("0.1");
  const [formError, setFormError] = useState<string | null>(null);

  const { isConnected } = useAccount();
  const treasuryAddress = protocolConfig.contracts.daoTreasury;

  const balanceQuery = useBalance({
    address: treasuryAddress,
    query: { enabled: Boolean(treasuryAddress) },
  });

  const {
    data: txHash,
    writeContract,
    isPending: isWriting,
    error: writeError,
  } = useWriteContract();

  const receiptQuery = useWaitForTransactionReceipt({
    hash: txHash,
    query: { enabled: Boolean(txHash) },
  });

  function handleDeposit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!amountEth.trim() || Number(amountEth) <= 0) {
      setFormError("Enter an ETH amount greater than 0.");
      return;
    }
    if (!isConnected) {
      setFormError("Connect your wallet to deposit ETH.");
      return;
    }
    if (!treasuryAddress) {
      setFormError("DAOTreasury address is not configured.");
      return;
    }

    writeContract({
      address: treasuryAddress,
      abi: treasuryAbi,
      functionName: "depositETH",
      value: parseEther(amountEth.trim()),
    });
  }

  return (
    <div className="space-y-12">
      <div className="border-b border-stone-200/80 pb-8 space-y-2 max-w-2xl">
        <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
          Treasury
        </h1>
        <p className="text-base text-stone-600">
          Protocol vault controlled exclusively by GovernanceTimelock disbursements.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Vault Telemetry */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-stone-200/80 p-8 shadow-editorial space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-widest text-indigo-800">
              Vault Balance
            </span>
            <Landmark className="w-5 h-5 text-stone-400" />
          </div>

          <div className="font-editorial text-4xl sm:text-5xl font-bold text-stone-900 tabular-nums">
            {balanceQuery.data
              ? `${Number(formatEther(balanceQuery.data.value)).toFixed(4)} ${balanceQuery.data.symbol}`
              : balanceQuery.isLoading
                ? "..."
                : "—"}
          </div>

          <div className="pt-4 border-t border-stone-100 space-y-2 text-xs font-mono text-stone-500">
            <div>Contract: {treasuryAddress || "Not configured"}</div>
            <div>Execution Authority: GovernanceTimelock (48h min delay)</div>
          </div>
        </div>

        {/* Right: Deposit Card */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Deposit ETH
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Fund the MeritDAO treasury via <code className="font-mono">DAOTreasury.depositETH</code>.
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleDeposit}>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-2">
                Amount (ETH)
              </label>
              <input
                type="text"
                value={amountEth}
                onChange={(e) => setAmountEth(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            {(formError || writeError) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                {formError || writeError?.message}
              </div>
            )}

            {txHash && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-xl p-3">
                {receiptQuery.isSuccess
                  ? `Confirmed in block #${receiptQuery.data.blockNumber.toString()}`
                  : `Tx submitted: ${shortenHex(txHash)}`}
              </div>
            )}

            <button
              type="submit"
              disabled={isWriting || receiptQuery.isLoading}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
            >
              <span>
                {isWriting
                  ? "Confirm in Wallet..."
                  : receiptQuery.isLoading
                    ? "Waiting for Confirmation..."
                    : "Deposit to Treasury"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
