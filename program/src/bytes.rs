//! Reads fixed little-endian fields one after another, with no panics: a short read returns the given error.

use crate::error::GuardError;

pub struct Fields<'a> {
    rest: &'a [u8],
    error: GuardError,
}

impl<'a> Fields<'a> {
    pub fn new(data: &'a [u8], error: GuardError) -> Self {
        Self { rest: data, error }
    }

    pub fn take<const N: usize>(&mut self) -> Result<[u8; N], GuardError> {
        let (head, rest) = self.rest.split_first_chunk().ok_or(self.error)?;
        self.rest = rest;
        Ok(*head)
    }

    pub fn u8(&mut self) -> Result<u8, GuardError> {
        self.take::<1>().map(|[byte]| byte)
    }

    pub fn u16(&mut self) -> Result<u16, GuardError> {
        self.take().map(u16::from_le_bytes)
    }

    pub fn u32(&mut self) -> Result<u32, GuardError> {
        self.take().map(u32::from_le_bytes)
    }

    pub fn u64(&mut self) -> Result<u64, GuardError> {
        self.take().map(u64::from_le_bytes)
    }

    pub fn i64(&mut self) -> Result<i64, GuardError> {
        self.take().map(i64::from_le_bytes)
    }

    /// Nothing may be left over.
    pub fn end(self) -> Result<(), GuardError> {
        if self.rest.is_empty() { Ok(()) } else { Err(self.error) }
    }
}
