import "server-only";

export type OffsetWindow = Readonly<{
  offset: number;
  limit: number;
}>;

export type VersionedTarget = Readonly<{
  id: string;
  expectedVersion: number;
}>;

export type ConditionalWrite<T> =
  | Readonly<{ kind: "APPLIED"; value: T }>
  | Readonly<{ kind: "UNCHANGED"; value: T }>
  | Readonly<{ kind: "NOT_APPLIED" }>;

export type ConditionalDelete =
  | Readonly<{ kind: "DELETED" }>
  | Readonly<{ kind: "NOT_APPLIED" }>;
