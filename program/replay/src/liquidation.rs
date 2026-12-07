//! Phoenix's own liquidation. The SDK names this instruction but doesn't build it, so the account order and bytes come
//! from real SOL liquidations on the night of December 3.

use margin_call_sim::exchange::trader_account;
use margin_call_sim::{Exchange, SOL, SimError};
use phoenix_rise_ix::constants::PROD_PHOENIX_PROGRAM_ID;
use phoenix_rise_ix::discriminants::PhoenixInstruction;
use phoenix_rise_litesvm_test::{FixtureActor, parse_pubkey};
use solana_instruction::{AccountMeta, Instruction};
use solana_pubkey::Pubkey;

/// Sells the whole of a long at no less than `limit_ticks`.
pub fn liquidate_long(
    exchange: &Exchange,
    liquidator: Pubkey,
    trader: &FixtureActor,
    lots: u64,
    limit_ticks: u64,
) -> Result<Instruction, SimError> {
    let phoenix = exchange.accounts(SOL)?;
    let trader = trader_account(trader)?;
    let canonical_mint = parse_pubkey(&exchange.ctx.metadata_unchecked()?.keys().canonical_mint)?;

    let mut accounts = vec![
        AccountMeta::new_readonly(PROD_PHOENIX_PROGRAM_ID, false),
        AccountMeta::new_readonly(phoenix.log_authority, false),
        AccountMeta::new(phoenix.global_config, false),
        AccountMeta::new(liquidator, true),
        AccountMeta::new(trader, false),
        // The liquidator's own trader account, to receive a fee. Mainnet's fee is zero and its liquidator repeats the
        // liquidated account here.
        AccountMeta::new(trader, false),
        AccountMeta::new(phoenix.perp_asset_map, false),
    ];
    let indexes = phoenix.global_trader_index.iter().chain(&phoenix.active_trader_buffer);
    accounts.extend(indexes.map(|key| AccountMeta::new(*key, false)));
    accounts.push(AccountMeta::new(phoenix.orderbook, false));
    accounts.push(AccountMeta::new(phoenix.splines, false));

    let mut data = PhoenixInstruction::LiquidateViaMarketOrder.discriminant().to_vec();
    data.extend_from_slice(canonical_mint.as_ref());
    data.extend_from_slice(&lots.to_le_bytes());
    data.extend_from_slice(&limit_ticks.to_le_bytes());
    // The last nine bytes are the same in every real liquidation we looked at.
    data.push(0);
    data.extend_from_slice(&50_u64.to_le_bytes());
    Ok(Instruction { program_id: PROD_PHOENIX_PROGRAM_ID, accounts, data })
}
