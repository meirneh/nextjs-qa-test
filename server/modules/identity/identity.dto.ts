import "server-only";

import type { JsonValue } from "../../http/contracts.ts";
import type { UserSelf } from "../users/user.dto.ts";

export type RegisterRequest = Readonly<{
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}>;

export type LoginRequest = Readonly<{
  email: string;
  password: string;
}>;

type CartMergeConflicts = Readonly<{
  // Conflict fields belong to the deferred cart contract; do not define them here.
  conflicts: readonly JsonValue[];
}>;

export type CartMergeResult =
  | (CartMergeConflicts & Readonly<{
    status: "NOT_NEEDED" | "MERGED";
    reason: null;
  }>)
  | (CartMergeConflicts & Readonly<{
    status: "PENDING";
    reason: "QUANTITY_LIMIT" | "RETRY_REQUIRED";
  }>);

export type LoginResult = Readonly<{
  user: UserSelf;
  cartMerge: CartMergeResult;
}>;
