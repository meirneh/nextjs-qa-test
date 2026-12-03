import "server-only";

import type { PaginationInput } from "../../http/pagination.ts";
import type { UserRecord } from "./user.repository.ts";
import type { UserFilters, UserSort } from "./user.repository.ts";

export type UserSelf = Readonly<{
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRecord["role"];
  createdAt: string;
  updatedAt: string;
}>;

export type UpdateProfile = Readonly<{
  firstName?: string;
  lastName?: string;
  email?: string;
}>;

export type UserAdmin = UserSelf & Readonly<{
  status: "ACTIVE" | "INACTIVE";
  deactivatedAt: string | null;
}>;

export type UserListQuery = PaginationInput & UserFilters & Readonly<{
  sort: UserSort;
}>;

export type UpdateUser = UpdateProfile;

export type SetUserRole = Readonly<{
  role: "CUSTOMER" | "ADMIN";
}>;

export function toUserSelf(record: UserRecord): UserSelf {
  return {
    id: record.id,
    firstName: record.firstName,
    lastName: record.lastName,
    email: record.emailNormalized,
    role: record.role,
    createdAt: new Date(record.createdAt).toISOString(),
    updatedAt: new Date(record.updatedAt).toISOString(),
  };
}

export function toUserAdmin(record: UserRecord): UserAdmin {
  return {
    ...toUserSelf(record),
    status: record.deactivatedAt === null ? "ACTIVE" : "INACTIVE",
    deactivatedAt: record.deactivatedAt === null
      ? null
      : new Date(record.deactivatedAt).toISOString(),
  };
}
