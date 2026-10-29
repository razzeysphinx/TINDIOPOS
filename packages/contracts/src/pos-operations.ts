import type { PosCartLine } from "./cart.js";
import type { PosCustomer } from "./pos-data.js";

export type PosStore = {
  id: string;
  name: string;
};

export type PosRegister = {
  id: string;
  storeId: string;
  name: string;
  code: string;
};

export type PosActiveShift = {
  id: string;
  storeId: string;
  registerId: string;
  openingCashMinor: number;
  openedAt: string;
};

export type PosOpenTicket = {
  id: string;
  label: string;
  note: string | null;
  customer: PosCustomer | null;
  diningOptionId: string | null;
  assignedEmployeeId: string | null;
  cart: PosCartLine[];
  updatedAt: string;
};

export type PosTicketAssignee = {
  id: string;
  fullName: string;
};

export type TicketActionResult =
  | {
      ok: true;
      ticketId: string;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

export type TicketMutationResult =
  | {
      ok: true;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

export type PosOpenShiftFailureCode =
  | "SHIFT_OPEN_PERMISSION_REQUIRED"
  | "SHIFT_OPEN_INPUT_INVALID"
  | "DEVICE_ENROLLMENT_REQUIRED"
  | "DEVICE_ASSIGNMENT_REQUIRED"
  | "EMPLOYEE_STORE_ASSIGNMENT_REQUIRED"
  | "REGISTER_UNAVAILABLE"
  | "REGISTER_ALREADY_OPEN"
  | "EMPLOYEE_SHIFT_ALREADY_OPEN"
  | "SHIFT_OPEN_UNCONFIRMED";

export type PosOpenShiftV2Failure = {
  ok: false;
  code: PosOpenShiftFailureCode;
  message: string;
  nextAction: string;
  retryable: boolean;
};

export type PosOpenShiftV2Response =
  | { ok: true; message: string; shift: PosActiveShift; resumed: boolean }
  | PosOpenShiftV2Failure;

export type PosClientUpgradeRequiredResponse = {
  ok: false;
  code: "POS_CLIENT_UPGRADE_REQUIRED";
  requiredCapability: "SHIFT_CUSTODY_FINALIZATION_V1";
  retryable: false;
  preservesRecovery: true;
  message: string;
};

export type PosCloseShiftV2Response =
  | {
      ok: true;
      message: string;
      closeSummary?: {
        expectedCashMinor: number;
        countedCashMinor: number;
        differenceMinor: number;
      };
    }
  | { ok: false; message: string }
  | PosClientUpgradeRequiredResponse;
