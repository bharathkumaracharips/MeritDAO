import { Address, PublicClient, WalletClient, parseAbi, keccak256, toHex } from 'viem';
import { MemberRecord, ContributionRecord, ProtocolDeploymentConfig, MembershipStatus } from './types.js';

export class ReputationDAOClient {
  constructor(
    public readonly config: ProtocolDeploymentConfig,
    public readonly publicClient: PublicClient,
    public readonly walletClient?: WalletClient
  ) {}

  async getMember(memberAddress: Address): Promise<MemberRecord> {
    const abi = parseAbi([
      'function getMember(address) view returns ((address,bytes32,uint8,uint256,uint256,string))'
    ]);
    const res = await this.publicClient.readContract({
      address: this.config.membershipRegistry,
      abi,
      functionName: 'getMember',
      args: [memberAddress]
    }) as [Address, `0x${string}`, number, bigint, bigint, string];

    return {
      walletAddress: res[0],
      identityNullifier: res[1],
      status: res[2] as MembershipStatus,
      registeredAt: res[3],
      lastActiveAt: res[4],
      metadataURI: res[5]
    };
  }

  async getReputationBalance(account: Address): Promise<bigint> {
    const abi = parseAbi(['function balanceOf(address) view returns (uint256)']);
    return await this.publicClient.readContract({
      address: this.config.reputationToken,
      abi,
      functionName: 'balanceOf',
      args: [account]
    }) as bigint;
  }

  async getPastVotes(account: Address, blockNumber: bigint): Promise<bigint> {
    const abi = parseAbi(['function getPastVotes(address,uint256) view returns (uint256)']);
    return await this.publicClient.readContract({
      address: this.config.reputationToken,
      abi,
      functionName: 'getPastVotes',
      args: [account, blockNumber]
    }) as bigint;
  }
}
