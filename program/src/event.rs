//! One 48-byte record per cut, written with `sol_log_data` so it shows up as "Program data:" in the logs.

use pinocchio::log::sol_log_data;

use crate::cut::Position;

pub const EVENT_LEN: usize = 48;
pub const EVENT_MAGIC: [u8; 8] = *b"MCEVENT1";

pub fn log_cut(tag: u8, asset_id: u32, before: &Position, after: &Position, actions: u64) {
    sol_log_data(&[&encode_cut(tag, asset_id, before, after, actions)]);
}

pub fn encode_cut(
    tag: u8,
    asset_id: u32,
    before: &Position,
    after: &Position,
    actions: u64,
) -> [u8; EVENT_LEN] {
    let mut data = [0; EVENT_LEN];
    data[0..8].copy_from_slice(&EVENT_MAGIC);
    data[8] = tag;
    data[12..16].copy_from_slice(&asset_id.to_le_bytes());
    data[16..24].copy_from_slice(&before.lots.to_le_bytes());
    data[24..32].copy_from_slice(&after.lots.to_le_bytes());
    data[32..36].copy_from_slice(&before.distance_bps.to_le_bytes());
    data[36..40].copy_from_slice(&after.distance_bps.to_le_bytes());
    data[40..48].copy_from_slice(&actions.to_le_bytes());
    data
}
