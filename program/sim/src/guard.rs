//! A client for the guard program, written from `docs/SPEC.md` section 1.

use base64::{Engine, prelude::BASE64_STANDARD};
use phoenix_rise_ix::hawkeye::HAWKEYE_PROGRAM_ID;
use phoenix_rise_ix::constants::PROD_PHOENIX_PROGRAM_ID;
use solana_instruction::{AccountMeta, Instruction};
use solana_pubkey::Pubkey;

use crate::PhoenixAccounts;

pub const GUARD_PROGRAM: Pubkey =
    solana_pubkey::pubkey!("RingmNH5yPc1wuVhbthjhW7X5bVenEiiuY821wCovR4");
pub const SYSTEM_PROGRAM: Pubkey = solana_pubkey::pubkey!("11111111111111111111111111111111");

pub const ANYTIME: u8 = 1;
pub const ERROR_BASE: u32 = 0x4D43_0000;

const ARM: u8 = 0;
const UPDATE: u8 = 1;
const CUT: u8 = 2;
const HOLD: u8 = 3;
const BACKSTOP: u8 = 4;
const DISARM: u8 = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Settings {
    pub operator: Pubkey,
    pub call_line_bps: u16,
    pub act_line_bps: u16,
    pub backstop_cut_bps: u16,
    pub max_slippage_bps: u16,
    pub flags: u8,
}

impl Settings {
    /// The settings of the December 3 replay: call at 5%, act at 2%, the backstop cuts half, 1% slippage.
    pub fn new(operator: Pubkey) -> Self {
        Self {
            operator,
            call_line_bps: 500,
            act_line_bps: 200,
            backstop_cut_bps: 5_000,
            max_slippage_bps: 100,
            flags: 0,
        }
    }

    fn encode(&self, tag: u8) -> Vec<u8> {
        let mut data = vec![tag];
        data.extend_from_slice(self.operator.as_ref());
        for value in [
            self.call_line_bps,
            self.act_line_bps,
            self.backstop_cut_bps,
            self.max_slippage_bps,
        ] {
            data.extend_from_slice(&value.to_le_bytes());
        }
        data.push(self.flags);
        data
    }
}

pub fn guard_address(trader: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"guard", trader.as_ref()], &GUARD_PROGRAM).0
}

pub fn arm(owner: Pubkey, trader: Pubkey, settings: &Settings) -> Instruction {
    instruction(
        vec![
            AccountMeta::new(owner, true),
            AccountMeta::new(guard_address(&trader), false),
            AccountMeta::new_readonly(trader, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
        ],
        settings.encode(ARM),
    )
}

pub fn update(owner: Pubkey, trader: Pubkey, settings: &Settings) -> Instruction {
    instruction(
        vec![
            AccountMeta::new_readonly(owner, true),
            AccountMeta::new(guard_address(&trader), false),
        ],
        settings.encode(UPDATE),
    )
}

pub fn cut(
    caller: Pubkey,
    trader: Pubkey,
    phoenix: &PhoenixAccounts,
    cut_bps: u16,
    expected_actions: u64,
    agreed_lots: i64,
) -> Instruction {
    let mut data = vec![CUT];
    data.extend_from_slice(&phoenix.asset_id.to_le_bytes());
    data.extend_from_slice(&cut_bps.to_le_bytes());
    data.extend_from_slice(&expected_actions.to_le_bytes());
    data.extend_from_slice(&agreed_lots.to_le_bytes());
    data.extend_from_slice(&phoenix.index_counts());
    instruction(cut_accounts(caller, trader, phoenix), data)
}

pub fn backstop(
    caller: Pubkey,
    trader: Pubkey,
    phoenix: &PhoenixAccounts,
    expected_actions: u64,
) -> Instruction {
    let mut data = vec![BACKSTOP];
    data.extend_from_slice(&phoenix.asset_id.to_le_bytes());
    data.extend_from_slice(&expected_actions.to_le_bytes());
    data.extend_from_slice(&phoenix.index_counts());
    instruction(cut_accounts(caller, trader, phoenix), data)
}

pub fn hold(operator: Pubkey, trader: Pubkey, slots: u32, expected_actions: u64) -> Instruction {
    let mut data = vec![HOLD];
    data.extend_from_slice(&slots.to_le_bytes());
    data.extend_from_slice(&expected_actions.to_le_bytes());
    instruction(
        vec![
            AccountMeta::new_readonly(operator, true),
            AccountMeta::new(guard_address(&trader), false),
        ],
        data,
    )
}

pub fn disarm(owner: Pubkey, trader: Pubkey) -> Instruction {
    instruction(
        vec![AccountMeta::new(owner, true), AccountMeta::new(guard_address(&trader), false)],
        vec![DISARM],
    )
}

fn cut_accounts(caller: Pubkey, trader: Pubkey, phoenix: &PhoenixAccounts) -> Vec<AccountMeta> {
    let mut accounts = vec![
        AccountMeta::new_readonly(caller, true),
        AccountMeta::new(guard_address(&trader), false),
        AccountMeta::new(trader, false),
        AccountMeta::new_readonly(PROD_PHOENIX_PROGRAM_ID, false),
        AccountMeta::new_readonly(HAWKEYE_PROGRAM_ID, false),
        AccountMeta::new_readonly(phoenix.log_authority, false),
        AccountMeta::new(phoenix.global_config, false),
        AccountMeta::new(phoenix.perp_asset_map, false),
        AccountMeta::new(phoenix.orderbook, false),
        AccountMeta::new(phoenix.splines, false),
    ];
    let indexes = phoenix.global_trader_index.iter().chain(&phoenix.active_trader_buffer);
    accounts.extend(indexes.map(|key| AccountMeta::new(*key, false)));
    accounts
}

fn instruction(accounts: Vec<AccountMeta>, data: Vec<u8>) -> Instruction {
    Instruction { program_id: GUARD_PROGRAM, accounts, data }
}

/// The guard account, read at the offsets in the spec.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GuardAccount {
    pub owner: Pubkey,
    pub trader_account: Pubkey,
    pub settings: Settings,
    pub actions: u64,
    pub last_action_slot: u64,
    pub hold_until_slot: u64,
    pub bump: u8,
}

impl GuardAccount {
    pub fn read(data: &[u8]) -> Option<Self> {
        let data: &[u8; 144] = data.try_into().ok()?;
        if &data[0..8] != b"MCGUARD1" || data[138..144] != [0; 6] {
            return None;
        }
        Some(Self {
            owner: key(&data[8..40])?,
            trader_account: key(&data[40..72])?,
            settings: Settings {
                operator: key(&data[72..104])?,
                call_line_bps: u16::from_le_bytes(data[128..130].try_into().ok()?),
                act_line_bps: u16::from_le_bytes(data[130..132].try_into().ok()?),
                backstop_cut_bps: u16::from_le_bytes(data[132..134].try_into().ok()?),
                max_slippage_bps: u16::from_le_bytes(data[134..136].try_into().ok()?),
                flags: data[136],
            },
            actions: u64::from_le_bytes(data[104..112].try_into().ok()?),
            last_action_slot: u64::from_le_bytes(data[112..120].try_into().ok()?),
            hold_until_slot: u64::from_le_bytes(data[120..128].try_into().ok()?),
            bump: data[137],
        })
    }
}

fn key(bytes: &[u8]) -> Option<Pubkey> {
    bytes.try_into().ok().map(Pubkey::new_from_array)
}

/// What a Cut or Backstop wrote to the logs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CutEvent {
    pub tag: u8,
    pub asset_id: u32,
    pub lots_before: i64,
    pub lots_after: i64,
    /// `None` when Phoenix gives no liquidation price.
    pub distance_before_bps: Option<u32>,
    pub distance_after_bps: Option<u32>,
    pub actions: u64,
}

pub fn cut_events(logs: &[String]) -> Vec<CutEvent> {
    logs.iter()
        .filter_map(|line| line.strip_prefix("Program data: "))
        .filter_map(|encoded| BASE64_STANDARD.decode(encoded.trim()).ok())
        .filter_map(|bytes| read_event(&bytes))
        .collect()
}

fn read_event(bytes: &[u8]) -> Option<CutEvent> {
    let data: &[u8; 48] = bytes.try_into().ok()?;
    if &data[0..8] != b"MCEVENT1" || data[9..12] != [0; 3] {
        return None;
    }
    let distance = |range: std::ops::Range<usize>| -> Option<u32> {
        let bps = u32::from_le_bytes(data[range].try_into().ok()?);
        (bps != u32::MAX).then_some(bps)
    };
    Some(CutEvent {
        tag: data[8],
        asset_id: u32::from_le_bytes(data[12..16].try_into().ok()?),
        lots_before: i64::from_le_bytes(data[16..24].try_into().ok()?),
        lots_after: i64::from_le_bytes(data[24..32].try_into().ok()?),
        distance_before_bps: distance(32..36),
        distance_after_bps: distance(36..40),
        actions: u64::from_le_bytes(data[40..48].try_into().ok()?),
    })
}
