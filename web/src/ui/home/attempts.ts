/** What someone could try with our trading key, and what the program does about it. Each one names the test that tries it for real. */

export interface Attempt {
  name: string;
  works: boolean;
  verdict: string;
  why: string;
  /** In program/tests. */
  test: string;
}

export const ATTEMPTS: readonly Attempt[] = [
  {
    name: "Trade with the key on Phoenix",
    works: false,
    verdict: "Phoenix refuses.",
    why: "The key isn’t allowed to trade on your account. Only the program is, and it makes its own orders.",
    test: "the_operator_key_cant_trade_on_phoenix_by_itself",
  },
  {
    name: "Make the position bigger",
    works: false,
    verdict: "The transaction fails.",
    why: "After every order the program looks at the position again. If it isn’t smaller and on the same side, everything is undone.",
    test: "corrupted_instructions_never_grow_or_flip_a_position",
  },
  {
    name: "Sell it to yourself for almost nothing",
    works: false,
    verdict: "The order doesn’t fill.",
    why: "A cut never sells more than 1% below Phoenix’s price. Nothing fills beyond that.",
    test: "a_cut_never_fills_below_the_owners_slippage_limit",
  },
  {
    name: "Cut it while it’s safe",
    works: false,
    verdict: "The program refuses.",
    why: "It reads the distance to liquidation itself. Before your line, there is no cut, unless you switched that on.",
    test: "a_cut_is_allowed_exactly_at_the_call_line_and_not_before_it",
  },
  {
    name: "Change the rules first",
    works: false,
    verdict: "The program refuses.",
    why: "Only your wallet can change the settings or switch it off.",
    test: "only_the_owner_can_update_or_disarm",
  },
  {
    name: "Cut it in half when it’s in danger",
    works: true,
    verdict: "That works.",
    why: "It’s the one thing the key is for. The position gets smaller and the money stays in the account. The most a thief could do is be the buyer, at most 1% under the market.",
    test: "cuts_a_long_in_half",
  },
];
