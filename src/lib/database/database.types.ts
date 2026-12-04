// Generated from guarded local PostgreSQL catalogs. Do not edit schema types manually.
export type Json = string | number | boolean | null | {
    [key: string]: Json | undefined;
} | Json[];
export type Database = {
    public: {
        Tables: {
            advanced_checkout_requests: {
                Row: {
                    actor_employee_id: string;
                    completed_at: string | null;
                    created_at: string;
                    id: string;
                    idempotency_key: string;
                    organization_id: string;
                    request_payload: Json;
                    sale_id: string | null;
                    state: string;
                };
                Insert: {
                    actor_employee_id: string;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    idempotency_key: string;
                    organization_id: string;
                    request_payload: Json;
                    sale_id?: string | null;
                    state?: string;
                };
                Update: {
                    actor_employee_id?: string;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    request_payload?: Json;
                    sale_id?: string | null;
                    state?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "advanced_checkout_requests_actor_organization_fkey";
                        "columns": [
                            "actor_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "advanced_checkout_requests_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "advanced_checkout_requests_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            approval_requests: {
                Row: {
                    approved_by_employee_id: string | null;
                    consumed_at: string | null;
                    created_at: string;
                    decided_at: string | null;
                    execution_idempotency_key: string | null;
                    expires_at: string;
                    id: string;
                    operation_code: string;
                    organization_id: string;
                    reason: string;
                    register_id: string | null;
                    request_payload: Json;
                    requested_amount_minor: number | null;
                    requested_at: string;
                    requested_by_employee_id: string;
                    requesting_operator_session_id: string | null;
                    status: string;
                    store_id: string | null;
                    updated_at: string;
                };
                Insert: {
                    approved_by_employee_id?: string | null;
                    consumed_at?: string | null;
                    created_at?: string;
                    decided_at?: string | null;
                    execution_idempotency_key?: string | null;
                    expires_at?: string;
                    id?: string;
                    operation_code: string;
                    organization_id: string;
                    reason: string;
                    register_id?: string | null;
                    request_payload: Json;
                    requested_amount_minor?: number | null;
                    requested_at?: string;
                    requested_by_employee_id: string;
                    requesting_operator_session_id?: string | null;
                    status?: string;
                    store_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    approved_by_employee_id?: string | null;
                    consumed_at?: string | null;
                    created_at?: string;
                    decided_at?: string | null;
                    execution_idempotency_key?: string | null;
                    expires_at?: string;
                    id?: string;
                    operation_code?: string;
                    organization_id?: string;
                    reason?: string;
                    register_id?: string | null;
                    request_payload?: Json;
                    requested_amount_minor?: number | null;
                    requested_at?: string;
                    requested_by_employee_id?: string;
                    requesting_operator_session_id?: string | null;
                    status?: string;
                    store_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "approval_requests_approved_employee_organization_fkey";
                        "columns": [
                            "approved_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "approval_requests_operator_scope_fk";
                        "columns": [
                            "requesting_operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "approval_requests_operator_session_fk";
                        "columns": [
                            "requesting_operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "approval_requests_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "approval_requests_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "approval_requests_requested_employee_organization_fkey";
                        "columns": [
                            "requested_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "approval_requests_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            approval_rules: {
                Row: {
                    amount_threshold_minor: number | null;
                    created_at: string;
                    decision: string;
                    id: string;
                    is_enabled: boolean;
                    operation_code: string;
                    organization_id: string;
                    updated_at: string;
                };
                Insert: {
                    amount_threshold_minor?: number | null;
                    created_at?: string;
                    decision?: string;
                    id?: string;
                    is_enabled?: boolean;
                    operation_code: string;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    amount_threshold_minor?: number | null;
                    created_at?: string;
                    decision?: string;
                    id?: string;
                    is_enabled?: boolean;
                    operation_code?: string;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "approval_rules_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            audit_logs: {
                Row: {
                    actor_employee_id: string | null;
                    amount_minor: number | null;
                    approval_request_id: string | null;
                    created_at: string;
                    event_type: string;
                    id: string;
                    metadata: Json;
                    operation_code: string | null;
                    operator_session_id: string | null;
                    organization_id: string;
                    reason: string | null;
                    register_id: string | null;
                    store_id: string | null;
                    subject_employee_id: string | null;
                };
                Insert: {
                    actor_employee_id?: string | null;
                    amount_minor?: number | null;
                    approval_request_id?: string | null;
                    created_at?: string;
                    event_type: string;
                    id?: string;
                    metadata?: Json;
                    operation_code?: string | null;
                    operator_session_id?: string | null;
                    organization_id: string;
                    reason?: string | null;
                    register_id?: string | null;
                    store_id?: string | null;
                    subject_employee_id?: string | null;
                };
                Update: {
                    actor_employee_id?: string | null;
                    amount_minor?: number | null;
                    approval_request_id?: string | null;
                    created_at?: string;
                    event_type?: string;
                    id?: string;
                    metadata?: Json;
                    operation_code?: string | null;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    reason?: string | null;
                    register_id?: string | null;
                    store_id?: string | null;
                    subject_employee_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "audit_logs_actor_employee_organization_fkey";
                        "columns": [
                            "actor_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_approval_request_organization_fkey";
                        "columns": [
                            "approval_request_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "approval_requests";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_operator_scope_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "audit_logs_subject_employee_organization_fkey";
                        "columns": [
                            "subject_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            cash_movements: {
                Row: {
                    amount_minor: number;
                    created_at: string;
                    employee_id: string;
                    id: string;
                    idempotency_key: string;
                    movement_type: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    reason: string;
                    register_id: string;
                    shift_id: string;
                    store_id: string;
                };
                Insert: {
                    amount_minor: number;
                    created_at?: string;
                    employee_id: string;
                    id?: string;
                    idempotency_key: string;
                    movement_type: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    reason: string;
                    register_id: string;
                    shift_id: string;
                    store_id: string;
                };
                Update: {
                    amount_minor?: number;
                    created_at?: string;
                    employee_id?: string;
                    id?: string;
                    idempotency_key?: string;
                    movement_type?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    reason?: string;
                    register_id?: string;
                    shift_id?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "cash_movements_employee_organization_fkey";
                        "columns": [
                            "employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "cash_movements_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "cash_movements_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "cash_movements_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "cash_movements_shift_organization_fkey";
                        "columns": [
                            "shift_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "shifts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "cash_movements_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            categories: {
                Row: {
                    color: string | null;
                    created_at: string;
                    description: string | null;
                    icon: string | null;
                    id: string;
                    is_archived: boolean;
                    name: string;
                    organization_id: string;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    color?: string | null;
                    created_at?: string;
                    description?: string | null;
                    icon?: string | null;
                    id?: string;
                    is_archived?: boolean;
                    name: string;
                    organization_id: string;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    color?: string | null;
                    created_at?: string;
                    description?: string | null;
                    icon?: string | null;
                    id?: string;
                    is_archived?: boolean;
                    name?: string;
                    organization_id?: string;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "categories_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            checkout_requests: {
                Row: {
                    actor_employee_id: string | null;
                    completed_at: string | null;
                    created_at: string;
                    id: string;
                    idempotency_key: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    request_payload: Json;
                    sale_id: string | null;
                    state: string;
                };
                Insert: {
                    actor_employee_id?: string | null;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    idempotency_key: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    request_payload: Json;
                    sale_id?: string | null;
                    state?: string;
                };
                Update: {
                    actor_employee_id?: string | null;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    idempotency_key?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    request_payload?: Json;
                    sale_id?: string | null;
                    state?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "checkout_requests_actor_organization_fkey";
                        "columns": [
                            "actor_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "checkout_requests_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "checkout_requests_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "checkout_requests_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            customer_display_sessions: {
                Row: {
                    access_token_hash: string;
                    created_at: string;
                    created_by_employee_id: string;
                    current_state: Json;
                    id: string;
                    is_active: boolean;
                    last_published_at: string | null;
                    organization_id: string;
                    realtime_topic: string;
                    register_id: string;
                    revoked_at: string | null;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    access_token_hash: string;
                    created_at?: string;
                    created_by_employee_id: string;
                    current_state?: Json;
                    id?: string;
                    is_active?: boolean;
                    last_published_at?: string | null;
                    organization_id: string;
                    realtime_topic: string;
                    register_id: string;
                    revoked_at?: string | null;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    access_token_hash?: string;
                    created_at?: string;
                    created_by_employee_id?: string;
                    current_state?: Json;
                    id?: string;
                    is_active?: boolean;
                    last_published_at?: string | null;
                    organization_id?: string;
                    realtime_topic?: string;
                    register_id?: string;
                    revoked_at?: string | null;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "customer_display_sessions_created_by_employee_id_fkey";
                        "columns": [
                            "created_by_employee_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "customer_display_sessions_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "customer_display_sessions_register_id_fkey";
                        "columns": [
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "customer_display_sessions_store_id_fkey";
                        "columns": [
                            "store_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            customer_segment_memberships: {
                Row: {
                    created_at: string;
                    customer_id: string;
                    organization_id: string;
                    segment_id: string;
                };
                Insert: {
                    created_at?: string;
                    customer_id: string;
                    organization_id: string;
                    segment_id: string;
                };
                Update: {
                    created_at?: string;
                    customer_id?: string;
                    organization_id?: string;
                    segment_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "customer_segment_memberships_customer_organization_fkey";
                        "columns": [
                            "customer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "customer_segment_memberships_segment_organization_fkey";
                        "columns": [
                            "segment_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customer_segments";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            customer_segments: {
                Row: {
                    created_at: string;
                    description: string | null;
                    id: string;
                    name: string;
                    organization_id: string;
                };
                Insert: {
                    created_at?: string;
                    description?: string | null;
                    id?: string;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    created_at?: string;
                    description?: string | null;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "customer_segments_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            customers: {
                Row: {
                    address: string | null;
                    birthday: string | null;
                    created_at: string;
                    customer_number: number;
                    email: string | null;
                    full_name: string;
                    id: string;
                    loyalty_card_code: string;
                    notes: string | null;
                    organization_id: string;
                    phone: string | null;
                    status: string;
                    updated_at: string;
                };
                Insert: {
                    address?: string | null;
                    birthday?: string | null;
                    created_at?: string;
                    customer_number?: number;
                    email?: string | null;
                    full_name: string;
                    id?: string;
                    loyalty_card_code?: string;
                    notes?: string | null;
                    organization_id: string;
                    phone?: string | null;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    address?: string | null;
                    birthday?: string | null;
                    created_at?: string;
                    customer_number?: number;
                    email?: string | null;
                    full_name?: string;
                    id?: string;
                    loyalty_card_code?: string;
                    notes?: string | null;
                    organization_id?: string;
                    phone?: string | null;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "customers_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            dining_options: {
                Row: {
                    color: string | null;
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    is_default: boolean;
                    name: string;
                    organization_id: string;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    color?: string | null;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    is_default?: boolean;
                    name: string;
                    organization_id: string;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    color?: string | null;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    is_default?: boolean;
                    name?: string;
                    organization_id?: string;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "dining_options_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            discounts: {
                Row: {
                    amount_minor: number | null;
                    created_at: string;
                    discount_type: string;
                    id: string;
                    is_active: boolean;
                    name: string;
                    organization_id: string;
                    percentage_bps: number | null;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    amount_minor?: number | null;
                    created_at?: string;
                    discount_type: string;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    organization_id: string;
                    percentage_bps?: number | null;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    amount_minor?: number | null;
                    created_at?: string;
                    discount_type?: string;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    organization_id?: string;
                    percentage_bps?: number | null;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "discounts_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            employee_invitations: {
                Row: {
                    accepted_at: string | null;
                    accepted_by: string | null;
                    created_at: string;
                    email: string;
                    employee_number: string;
                    expires_at: string;
                    id: string;
                    invited_by: string;
                    job_title: string | null;
                    organization_id: string;
                    organization_name_snapshot: string;
                    revoked_at: string | null;
                    role_id: string;
                    role_name_snapshot: string;
                    store_id: string;
                    store_name_snapshot: string;
                    token_hash: string;
                };
                Insert: {
                    accepted_at?: string | null;
                    accepted_by?: string | null;
                    created_at?: string;
                    email: string;
                    employee_number: string;
                    expires_at?: string;
                    id?: string;
                    invited_by: string;
                    job_title?: string | null;
                    organization_id: string;
                    organization_name_snapshot: string;
                    revoked_at?: string | null;
                    role_id: string;
                    role_name_snapshot: string;
                    store_id: string;
                    store_name_snapshot: string;
                    token_hash: string;
                };
                Update: {
                    accepted_at?: string | null;
                    accepted_by?: string | null;
                    created_at?: string;
                    email?: string;
                    employee_number?: string;
                    expires_at?: string;
                    id?: string;
                    invited_by?: string;
                    job_title?: string | null;
                    organization_id?: string;
                    organization_name_snapshot?: string;
                    revoked_at?: string | null;
                    role_id?: string;
                    role_name_snapshot?: string;
                    store_id?: string;
                    store_name_snapshot?: string;
                    token_hash?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "employee_invitations_accepted_by_profile_fkey";
                        "columns": [
                            "accepted_by"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "profiles";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_invitations_inviter_organization_fkey";
                        "columns": [
                            "invited_by",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_invitations_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_invitations_role_organization_fkey";
                        "columns": [
                            "role_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "roles";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_invitations_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            employee_roles: {
                Row: {
                    created_at: string;
                    employee_id: string;
                    organization_id: string;
                    role_id: string;
                };
                Insert: {
                    created_at?: string;
                    employee_id: string;
                    organization_id: string;
                    role_id: string;
                };
                Update: {
                    created_at?: string;
                    employee_id?: string;
                    organization_id?: string;
                    role_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "employee_roles_employee_organization_fkey";
                        "columns": [
                            "employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_roles_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_roles_role_organization_fkey";
                        "columns": [
                            "role_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "roles";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            employee_stores: {
                Row: {
                    created_at: string;
                    employee_id: string;
                    organization_id: string;
                    store_id: string;
                };
                Insert: {
                    created_at?: string;
                    employee_id: string;
                    organization_id: string;
                    store_id: string;
                };
                Update: {
                    created_at?: string;
                    employee_id?: string;
                    organization_id?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "employee_stores_employee_organization_fkey";
                        "columns": [
                            "employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_stores_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "employee_stores_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            employees: {
                Row: {
                    archived_at: string | null;
                    created_at: string;
                    employee_number: string;
                    id: string;
                    job_title: string | null;
                    organization_id: string;
                    profile_id: string;
                    status: string;
                    updated_at: string;
                };
                Insert: {
                    archived_at?: string | null;
                    created_at?: string;
                    employee_number: string;
                    id?: string;
                    job_title?: string | null;
                    organization_id: string;
                    profile_id: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    archived_at?: string | null;
                    created_at?: string;
                    employee_number?: string;
                    id?: string;
                    job_title?: string | null;
                    organization_id?: string;
                    profile_id?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "employees_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "employees_profile_id_fkey";
                        "columns": [
                            "profile_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "profiles";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            goods_receipt_lines: {
                Row: {
                    base_quantity_received: number;
                    goods_receipt_id: string;
                    id: string;
                    organization_id: string;
                    purchase_order_line_id: string;
                    purchase_unit_code_snapshot: string;
                    purchase_unit_cost_minor: number;
                    purchase_unit_factor_to_base: number;
                    quantity_received: number;
                    stock_unit_cost_minor: number;
                };
                Insert: {
                    base_quantity_received: number;
                    goods_receipt_id: string;
                    id?: string;
                    organization_id: string;
                    purchase_order_line_id: string;
                    purchase_unit_code_snapshot: string;
                    purchase_unit_cost_minor: number;
                    purchase_unit_factor_to_base: number;
                    quantity_received: number;
                    stock_unit_cost_minor: number;
                };
                Update: {
                    base_quantity_received?: number;
                    goods_receipt_id?: string;
                    id?: string;
                    organization_id?: string;
                    purchase_order_line_id?: string;
                    purchase_unit_code_snapshot?: string;
                    purchase_unit_cost_minor?: number;
                    purchase_unit_factor_to_base?: number;
                    quantity_received?: number;
                    stock_unit_cost_minor?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "goods_receipt_lines_order_line_fkey";
                        "columns": [
                            "purchase_order_line_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "purchase_order_lines";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "goods_receipt_lines_receipt_organization_fkey";
                        "columns": [
                            "goods_receipt_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "goods_receipts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            goods_receipts: {
                Row: {
                    id: string;
                    note: string | null;
                    operation_id: string;
                    organization_id: string;
                    purchase_order_id: string;
                    receipt_number: number;
                    received_at: string;
                    received_by_employee_id: string;
                    store_id: string;
                };
                Insert: {
                    id?: string;
                    note?: string | null;
                    operation_id: string;
                    organization_id: string;
                    purchase_order_id: string;
                    receipt_number: number;
                    received_at?: string;
                    received_by_employee_id: string;
                    store_id: string;
                };
                Update: {
                    id?: string;
                    note?: string | null;
                    operation_id?: string;
                    organization_id?: string;
                    purchase_order_id?: string;
                    receipt_number?: number;
                    received_at?: string;
                    received_by_employee_id?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "goods_receipts_employee_organization_fkey";
                        "columns": [
                            "received_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "goods_receipts_order_organization_fkey";
                        "columns": [
                            "purchase_order_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "purchase_orders";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "goods_receipts_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "goods_receipts_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_adjustment_import_batches: {
                Row: {
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    item_count: number;
                    operation_id: string;
                    organization_id: string;
                    payload_fingerprint: string;
                    reason_code: string;
                    store_id: string;
                };
                Insert: {
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    item_count: number;
                    operation_id: string;
                    organization_id: string;
                    payload_fingerprint: string;
                    reason_code: string;
                    store_id: string;
                };
                Update: {
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    item_count?: number;
                    operation_id?: string;
                    organization_id?: string;
                    payload_fingerprint?: string;
                    reason_code?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_adjustment_import_batches_employee_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustment_import_batches_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustment_import_batches_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_adjustment_reasons: {
                Row: {
                    code: string;
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    movement_type: string;
                    name: string;
                    organization_id: string;
                };
                Insert: {
                    code: string;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    movement_type?: string;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    code?: string;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    movement_type?: string;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_adjustment_reasons_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            inventory_adjustments: {
                Row: {
                    adjustment_number: number;
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    import_batch_id: string | null;
                    note: string | null;
                    operation_id: string;
                    organization_id: string;
                    product_id: string;
                    quantity_delta: number;
                    reason_code: string;
                    store_id: string;
                    variant_id: string | null;
                };
                Insert: {
                    adjustment_number?: number;
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    import_batch_id?: string | null;
                    note?: string | null;
                    operation_id: string;
                    organization_id: string;
                    product_id: string;
                    quantity_delta: number;
                    reason_code: string;
                    store_id: string;
                    variant_id?: string | null;
                };
                Update: {
                    adjustment_number?: number;
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    import_batch_id?: string | null;
                    note?: string | null;
                    operation_id?: string;
                    organization_id?: string;
                    product_id?: string;
                    quantity_delta?: number;
                    reason_code?: string;
                    store_id?: string;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_adjustments_employee_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustments_import_batch_fkey";
                        "columns": [
                            "import_batch_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "inventory_adjustment_import_batches";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustments_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustments_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustments_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_adjustments_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_count_batch_documents: {
                Row: {
                    created_at: string;
                    id: string;
                    inventory_count_batch_id: string;
                    inventory_count_id: string;
                    organization_id: string;
                    store_id: string;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    inventory_count_batch_id: string;
                    inventory_count_id: string;
                    organization_id: string;
                    store_id: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    inventory_count_batch_id?: string;
                    inventory_count_id?: string;
                    organization_id?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_count_batch_documents_count_organization_fkey";
                        "columns": [
                            "inventory_count_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "inventory_counts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_count_batch_documents_inventory_count_batch_id_fkey";
                        "columns": [
                            "inventory_count_batch_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "inventory_count_batches";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_count_batch_documents_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_count_batch_documents_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_count_batches: {
                Row: {
                    batch_number: number;
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    name: string;
                    note: string | null;
                    organization_id: string;
                    updated_at: string;
                };
                Insert: {
                    batch_number?: number;
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    name: string;
                    note?: string | null;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    batch_number?: number;
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    name?: string;
                    note?: string | null;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_count_batches_employee_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_count_batches_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            inventory_count_lines: {
                Row: {
                    barcode_snapshot: string | null;
                    category_name_snapshot: string;
                    counted_at: string | null;
                    counted_quantity: number | null;
                    expected_quantity: number;
                    id: string;
                    inventory_count_id: string;
                    line_sort_order: number;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    reconciled_expected_quantity: number | null;
                    sku_snapshot: string | null;
                    unit_snapshot: string;
                    variant_id: string | null;
                    variant_name_snapshot: string | null;
                };
                Insert: {
                    barcode_snapshot?: string | null;
                    category_name_snapshot: string;
                    counted_at?: string | null;
                    counted_quantity?: number | null;
                    expected_quantity: number;
                    id?: string;
                    inventory_count_id: string;
                    line_sort_order?: number;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    reconciled_expected_quantity?: number | null;
                    sku_snapshot?: string | null;
                    unit_snapshot: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Update: {
                    barcode_snapshot?: string | null;
                    category_name_snapshot?: string;
                    counted_at?: string | null;
                    counted_quantity?: number | null;
                    expected_quantity?: number;
                    id?: string;
                    inventory_count_id?: string;
                    line_sort_order?: number;
                    organization_id?: string;
                    product_id?: string;
                    product_name_snapshot?: string;
                    reconciled_expected_quantity?: number | null;
                    sku_snapshot?: string | null;
                    unit_snapshot?: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_count_lines_count_organization_fkey";
                        "columns": [
                            "inventory_count_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "inventory_counts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_count_lines_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_count_lines_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_counts: {
                Row: {
                    completed_at: string | null;
                    completed_by_employee_id: string | null;
                    count_mode: string;
                    count_number: number;
                    id: string;
                    include_zero_stock: boolean;
                    note: string | null;
                    organization_id: string;
                    post_operation_id: string | null;
                    scope_reference_id: string | null;
                    scope_selection: Json;
                    scope_type: string;
                    sort_mode: string;
                    started_at: string;
                    started_by_employee_id: string;
                    status: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    completed_at?: string | null;
                    completed_by_employee_id?: string | null;
                    count_mode?: string;
                    count_number?: number;
                    id?: string;
                    include_zero_stock?: boolean;
                    note?: string | null;
                    organization_id: string;
                    post_operation_id?: string | null;
                    scope_reference_id?: string | null;
                    scope_selection?: Json;
                    scope_type?: string;
                    sort_mode?: string;
                    started_at?: string;
                    started_by_employee_id: string;
                    status?: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    completed_at?: string | null;
                    completed_by_employee_id?: string | null;
                    count_mode?: string;
                    count_number?: number;
                    id?: string;
                    include_zero_stock?: boolean;
                    note?: string | null;
                    organization_id?: string;
                    post_operation_id?: string | null;
                    scope_reference_id?: string | null;
                    scope_selection?: Json;
                    scope_type?: string;
                    sort_mode?: string;
                    started_at?: string;
                    started_by_employee_id?: string;
                    status?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_counts_completer_organization_fkey";
                        "columns": [
                            "completed_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_counts_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_counts_starter_organization_fkey";
                        "columns": [
                            "started_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_counts_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_levels: {
                Row: {
                    average_cost_minor: number;
                    cost_is_known: boolean;
                    id: string;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    store_id: string;
                    updated_at: string;
                    variant_id: string | null;
                };
                Insert: {
                    average_cost_minor?: number;
                    cost_is_known?: boolean;
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    quantity?: number;
                    store_id: string;
                    updated_at?: string;
                    variant_id?: string | null;
                };
                Update: {
                    average_cost_minor?: number;
                    cost_is_known?: boolean;
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    quantity?: number;
                    store_id?: string;
                    updated_at?: string;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_levels_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_levels_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_levels_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_levels_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_movements: {
                Row: {
                    actor_employee_id: string | null;
                    cost_is_known: boolean;
                    created_at: string;
                    id: string;
                    movement_type: string;
                    operation_id: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    product_id: string;
                    quantity_after: number;
                    quantity_before: number;
                    quantity_delta: number;
                    reason: string;
                    reason_code: string | null;
                    source_id: string | null;
                    source_type: string | null;
                    store_id: string;
                    unit_cost_minor: number;
                    unit_snapshot: string;
                    value_delta_minor: number;
                    variant_id: string | null;
                };
                Insert: {
                    actor_employee_id?: string | null;
                    cost_is_known?: boolean;
                    created_at?: string;
                    id?: string;
                    movement_type: string;
                    operation_id: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    product_id: string;
                    quantity_after: number;
                    quantity_before: number;
                    quantity_delta: number;
                    reason: string;
                    reason_code?: string | null;
                    source_id?: string | null;
                    source_type?: string | null;
                    store_id: string;
                    unit_cost_minor?: number;
                    unit_snapshot: string;
                    value_delta_minor?: number;
                    variant_id?: string | null;
                };
                Update: {
                    actor_employee_id?: string | null;
                    cost_is_known?: boolean;
                    created_at?: string;
                    id?: string;
                    movement_type?: string;
                    operation_id?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    product_id?: string;
                    quantity_after?: number;
                    quantity_before?: number;
                    quantity_delta?: number;
                    reason?: string;
                    reason_code?: string | null;
                    source_id?: string | null;
                    source_type?: string | null;
                    store_id?: string;
                    unit_cost_minor?: number;
                    unit_snapshot?: string;
                    value_delta_minor?: number;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_movements_actor_organization_fkey";
                        "columns": [
                            "actor_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_movements_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_movements_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_movements_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_movements_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_movements_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_policies: {
                Row: {
                    negative_stock_policy: string;
                    organization_id: string;
                    store_id: string;
                    updated_at: string;
                    updated_by_employee_id: string | null;
                };
                Insert: {
                    negative_stock_policy?: string;
                    organization_id: string;
                    store_id: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Update: {
                    negative_stock_policy?: string;
                    organization_id?: string;
                    store_id?: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_policies_employee_organization_fkey";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_policies_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_policies_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            inventory_policy_defaults: {
                Row: {
                    negative_stock_policy: string;
                    organization_id: string;
                    updated_at: string;
                    updated_by_employee_id: string | null;
                };
                Insert: {
                    negative_stock_policy?: string;
                    organization_id: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Update: {
                    negative_stock_policy?: string;
                    organization_id?: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_policy_defaults_employee_organization_fkey";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_policy_defaults_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            inventory_replenishment_rules: {
                Row: {
                    created_at: string;
                    id: string;
                    organization_id: string;
                    preferred_warehouse_id: string | null;
                    product_id: string;
                    reorder_point: number;
                    store_id: string;
                    target_stock: number;
                    updated_at: string;
                    updated_by_employee_id: string;
                    variant_id: string | null;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    preferred_warehouse_id?: string | null;
                    product_id: string;
                    reorder_point: number;
                    store_id: string;
                    target_stock: number;
                    updated_at?: string;
                    updated_by_employee_id: string;
                    variant_id?: string | null;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    preferred_warehouse_id?: string | null;
                    product_id?: string;
                    reorder_point?: number;
                    store_id?: string;
                    target_stock?: number;
                    updated_at?: string;
                    updated_by_employee_id?: string;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "inventory_replenishment_rules_employee_organization_fkey";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_replenishment_rules_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_replenishment_rules_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_replenishment_rules_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_replenishment_rules_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "inventory_replenishment_rules_warehouse_organization_fkey";
                        "columns": [
                            "preferred_warehouse_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "supply_chain_warehouses";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            kitchen_order_items: {
                Row: {
                    completed_at: string | null;
                    created_at: string;
                    id: string;
                    kitchen_order_id: string;
                    line_number: number;
                    modifiers_snapshot: Json;
                    organization_id: string;
                    product_name_snapshot: string;
                    quantity: number;
                    ready_at: string | null;
                    sale_item_id: string;
                    started_at: string | null;
                    station: string;
                    status: string;
                    variant_name_snapshot: string | null;
                };
                Insert: {
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    kitchen_order_id: string;
                    line_number: number;
                    modifiers_snapshot?: Json;
                    organization_id: string;
                    product_name_snapshot: string;
                    quantity: number;
                    ready_at?: string | null;
                    sale_item_id: string;
                    started_at?: string | null;
                    station?: string;
                    status?: string;
                    variant_name_snapshot?: string | null;
                };
                Update: {
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    kitchen_order_id?: string;
                    line_number?: number;
                    modifiers_snapshot?: Json;
                    organization_id?: string;
                    product_name_snapshot?: string;
                    quantity?: number;
                    ready_at?: string | null;
                    sale_item_id?: string;
                    started_at?: string | null;
                    station?: string;
                    status?: string;
                    variant_name_snapshot?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "kitchen_order_items_order_organization_fkey";
                        "columns": [
                            "kitchen_order_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "kitchen_orders";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_order_items_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_order_items_sale_item_organization_fkey";
                        "columns": [
                            "sale_item_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sale_items";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            kitchen_orders: {
                Row: {
                    completed_at: string | null;
                    created_at: string;
                    dining_option_name_snapshot: string;
                    id: string;
                    order_label: string;
                    order_note: string | null;
                    order_number: number;
                    organization_id: string;
                    priority: string;
                    ready_at: string | null;
                    register_id: string;
                    sale_id: string;
                    started_at: string | null;
                    status: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    completed_at?: string | null;
                    created_at?: string;
                    dining_option_name_snapshot: string;
                    id?: string;
                    order_label: string;
                    order_note?: string | null;
                    order_number: number;
                    organization_id: string;
                    priority?: string;
                    ready_at?: string | null;
                    register_id: string;
                    sale_id: string;
                    started_at?: string | null;
                    status?: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    completed_at?: string | null;
                    created_at?: string;
                    dining_option_name_snapshot?: string;
                    id?: string;
                    order_label?: string;
                    order_note?: string | null;
                    order_number?: number;
                    organization_id?: string;
                    priority?: string;
                    ready_at?: string | null;
                    register_id?: string;
                    sale_id?: string;
                    started_at?: string | null;
                    status?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "kitchen_orders_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_orders_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_orders_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_orders_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            kitchen_station_category_routes: {
                Row: {
                    category_id: string;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    station: string;
                    updated_at: string;
                    updated_by_employee_id: string;
                };
                Insert: {
                    category_id: string;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    station: string;
                    updated_at?: string;
                    updated_by_employee_id: string;
                };
                Update: {
                    category_id?: string;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    station?: string;
                    updated_at?: string;
                    updated_by_employee_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "kitchen_station_category_routes_category_organization_fkey";
                        "columns": [
                            "category_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "categories";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_station_category_routes_employee_organization_fkey";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "kitchen_station_category_routes_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            loyalty_card_events: {
                Row: {
                    actor_employee_id: string;
                    created_at: string;
                    customer_id: string;
                    event_type: string;
                    id: string;
                    idempotency_key: string | null;
                    loyalty_card_id: string;
                    organization_id: string;
                    reason: string | null;
                    register_id: string | null;
                    sale_id: string | null;
                    stamp_count_after: number;
                    stamp_count_before: number;
                    stamp_delta: number;
                    store_id: string | null;
                };
                Insert: {
                    actor_employee_id: string;
                    created_at?: string;
                    customer_id: string;
                    event_type: string;
                    id?: string;
                    idempotency_key?: string | null;
                    loyalty_card_id: string;
                    organization_id: string;
                    reason?: string | null;
                    register_id?: string | null;
                    sale_id?: string | null;
                    stamp_count_after: number;
                    stamp_count_before: number;
                    stamp_delta?: number;
                    store_id?: string | null;
                };
                Update: {
                    actor_employee_id?: string;
                    created_at?: string;
                    customer_id?: string;
                    event_type?: string;
                    id?: string;
                    idempotency_key?: string | null;
                    loyalty_card_id?: string;
                    organization_id?: string;
                    reason?: string | null;
                    register_id?: string | null;
                    sale_id?: string | null;
                    stamp_count_after?: number;
                    stamp_count_before?: number;
                    stamp_delta?: number;
                    store_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "loyalty_card_events_actor_organization_fkey";
                        "columns": [
                            "actor_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_card_events_card_organization_fkey";
                        "columns": [
                            "loyalty_card_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "loyalty_cards";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_card_events_customer_organization_fkey";
                        "columns": [
                            "customer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_card_events_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_card_events_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_card_events_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_card_events_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            loyalty_cards: {
                Row: {
                    card_code: string;
                    created_at: string;
                    customer_id: string;
                    deactivated_at: string | null;
                    deactivation_reason: string | null;
                    expires_at: string | null;
                    id: string;
                    issued_at: string;
                    issued_by_employee_id: string;
                    organization_id: string;
                    replaces_card_id: string | null;
                    stamp_count: number;
                    stamp_target: number;
                    status: string;
                    updated_at: string;
                    verification_token_hash: string;
                };
                Insert: {
                    card_code: string;
                    created_at?: string;
                    customer_id: string;
                    deactivated_at?: string | null;
                    deactivation_reason?: string | null;
                    expires_at?: string | null;
                    id?: string;
                    issued_at?: string;
                    issued_by_employee_id: string;
                    organization_id: string;
                    replaces_card_id?: string | null;
                    stamp_count?: number;
                    stamp_target?: number;
                    status?: string;
                    updated_at?: string;
                    verification_token_hash: string;
                };
                Update: {
                    card_code?: string;
                    created_at?: string;
                    customer_id?: string;
                    deactivated_at?: string | null;
                    deactivation_reason?: string | null;
                    expires_at?: string | null;
                    id?: string;
                    issued_at?: string;
                    issued_by_employee_id?: string;
                    organization_id?: string;
                    replaces_card_id?: string | null;
                    stamp_count?: number;
                    stamp_target?: number;
                    status?: string;
                    updated_at?: string;
                    verification_token_hash?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "loyalty_cards_customer_organization_fkey";
                        "columns": [
                            "customer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_cards_issued_by_organization_fkey";
                        "columns": [
                            "issued_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_cards_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_cards_replaces_card_fkey";
                        "columns": [
                            "replaces_card_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "loyalty_cards";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            loyalty_programs: {
                Row: {
                    created_at: string;
                    earn_points: number;
                    earn_spend_minor: number;
                    is_enabled: boolean;
                    minimum_redemption_points: number;
                    organization_id: string;
                    redemption_value_minor: number;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    earn_points?: number;
                    earn_spend_minor?: number;
                    is_enabled?: boolean;
                    minimum_redemption_points?: number;
                    organization_id: string;
                    redemption_value_minor?: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    earn_points?: number;
                    earn_spend_minor?: number;
                    is_enabled?: boolean;
                    minimum_redemption_points?: number;
                    organization_id?: string;
                    redemption_value_minor?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "loyalty_programs_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            loyalty_transactions: {
                Row: {
                    created_at: string;
                    customer_id: string;
                    entry_type: string;
                    id: string;
                    note: string | null;
                    organization_id: string;
                    points_delta: number;
                    refund_id: string | null;
                    sale_id: string | null;
                };
                Insert: {
                    created_at?: string;
                    customer_id: string;
                    entry_type: string;
                    id?: string;
                    note?: string | null;
                    organization_id: string;
                    points_delta: number;
                    refund_id?: string | null;
                    sale_id?: string | null;
                };
                Update: {
                    created_at?: string;
                    customer_id?: string;
                    entry_type?: string;
                    id?: string;
                    note?: string | null;
                    organization_id?: string;
                    points_delta?: number;
                    refund_id?: string | null;
                    sale_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "loyalty_transactions_customer_organization_fkey";
                        "columns": [
                            "customer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_transactions_refund_organization_fkey";
                        "columns": [
                            "refund_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "refunds";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "loyalty_transactions_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            modifier_groups: {
                Row: {
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    max_selections: number;
                    min_selections: number;
                    name: string;
                    organization_id: string;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    max_selections?: number;
                    min_selections?: number;
                    name: string;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    max_selections?: number;
                    min_selections?: number;
                    name?: string;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "modifier_groups_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            modifier_options: {
                Row: {
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    modifier_group_id: string;
                    name: string;
                    organization_id: string;
                    price_adjustment_minor: number;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    modifier_group_id: string;
                    name: string;
                    organization_id: string;
                    price_adjustment_minor?: number;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    modifier_group_id?: string;
                    name?: string;
                    organization_id?: string;
                    price_adjustment_minor?: number;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "modifier_options_group_organization_fkey";
                        "columns": [
                            "modifier_group_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "modifier_groups";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            offline_sync_events: {
                Row: {
                    attempt_count: number;
                    conflict_type: string | null;
                    created_at: string;
                    device_id: string | null;
                    device_name_snapshot: string | null;
                    employee_id: string;
                    employee_name_snapshot: string;
                    failure_message: string | null;
                    id: string;
                    idempotency_key: string;
                    last_attempt_at: string;
                    local_created_at: string | null;
                    local_receipt_reference: string;
                    official_receipt_number: number | null;
                    organization_id: string;
                    register_id: string;
                    register_name_snapshot: string;
                    shift_id: string | null;
                    state: string;
                    store_id: string;
                    store_name_snapshot: string;
                    updated_at: string;
                };
                Insert: {
                    attempt_count?: number;
                    conflict_type?: string | null;
                    created_at?: string;
                    device_id?: string | null;
                    device_name_snapshot?: string | null;
                    employee_id: string;
                    employee_name_snapshot: string;
                    failure_message?: string | null;
                    id?: string;
                    idempotency_key: string;
                    last_attempt_at?: string;
                    local_created_at?: string | null;
                    local_receipt_reference: string;
                    official_receipt_number?: number | null;
                    organization_id: string;
                    register_id: string;
                    register_name_snapshot: string;
                    shift_id?: string | null;
                    state: string;
                    store_id: string;
                    store_name_snapshot: string;
                    updated_at?: string;
                };
                Update: {
                    attempt_count?: number;
                    conflict_type?: string | null;
                    created_at?: string;
                    device_id?: string | null;
                    device_name_snapshot?: string | null;
                    employee_id?: string;
                    employee_name_snapshot?: string;
                    failure_message?: string | null;
                    id?: string;
                    idempotency_key?: string;
                    last_attempt_at?: string;
                    local_created_at?: string | null;
                    local_receipt_reference?: string;
                    official_receipt_number?: number | null;
                    organization_id?: string;
                    register_id?: string;
                    register_name_snapshot?: string;
                    shift_id?: string | null;
                    state?: string;
                    store_id?: string;
                    store_name_snapshot?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "offline_sync_events_device_organization_fkey";
                        "columns": [
                            "device_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_devices";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "offline_sync_events_employee_organization_fkey";
                        "columns": [
                            "employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "offline_sync_events_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "offline_sync_events_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "offline_sync_events_shift_organization_fkey";
                        "columns": [
                            "shift_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "shifts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "offline_sync_events_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            open_tickets: {
                Row: {
                    assigned_employee_id: string;
                    cart: Json;
                    created_at: string;
                    customer_id: string | null;
                    dining_option_id: string | null;
                    id: string;
                    label: string;
                    merged_into_ticket_id: string | null;
                    note: string | null;
                    opened_by_employee_id: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    register_id: string;
                    sale_id: string | null;
                    status: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    assigned_employee_id: string;
                    cart: Json;
                    created_at?: string;
                    customer_id?: string | null;
                    dining_option_id?: string | null;
                    id?: string;
                    label: string;
                    merged_into_ticket_id?: string | null;
                    note?: string | null;
                    opened_by_employee_id: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    register_id: string;
                    sale_id?: string | null;
                    status?: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    assigned_employee_id?: string;
                    cart?: Json;
                    created_at?: string;
                    customer_id?: string | null;
                    dining_option_id?: string | null;
                    id?: string;
                    label?: string;
                    merged_into_ticket_id?: string | null;
                    note?: string | null;
                    opened_by_employee_id?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    register_id?: string;
                    sale_id?: string | null;
                    status?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "open_tickets_assigned_employee_organization_fkey";
                        "columns": [
                            "assigned_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_customer_organization_fkey";
                        "columns": [
                            "customer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_dining_option_organization_fkey";
                        "columns": [
                            "dining_option_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "dining_options";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_employee_organization_fkey";
                        "columns": [
                            "opened_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_merged_into_organization_fkey";
                        "columns": [
                            "merged_into_ticket_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "open_tickets";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "open_tickets_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            organization_export_sessions: {
                Row: {
                    created_at: string;
                    delivered_at: string | null;
                    delivered_record_count: number | null;
                    delivery_manifest: Json;
                    expires_at: string;
                    id: string;
                    organization_id: string;
                    profile_id: string;
                };
                Insert: {
                    created_at?: string;
                    delivered_at?: string | null;
                    delivered_record_count?: number | null;
                    delivery_manifest?: Json;
                    expires_at: string;
                    id?: string;
                    organization_id: string;
                    profile_id: string;
                };
                Update: {
                    created_at?: string;
                    delivered_at?: string | null;
                    delivered_record_count?: number | null;
                    delivery_manifest?: Json;
                    expires_at?: string;
                    id?: string;
                    organization_id?: string;
                    profile_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "organization_export_sessions_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "organization_export_sessions_profile_id_fkey";
                        "columns": [
                            "profile_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "profiles";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            organization_features: {
                Row: {
                    created_at: string;
                    feature_key: string;
                    is_enabled: boolean;
                    organization_id: string;
                    updated_at: string;
                    updated_by_employee_id: string | null;
                };
                Insert: {
                    created_at?: string;
                    feature_key: string;
                    is_enabled?: boolean;
                    organization_id: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Update: {
                    created_at?: string;
                    feature_key?: string;
                    is_enabled?: boolean;
                    organization_id?: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "organization_features_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "organization_features_updated_by_employee_fkey";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            organization_rate_limit_windows: {
                Row: {
                    action_code: string;
                    created_at: string;
                    organization_id: string;
                    profile_id: string;
                    request_count: number;
                    updated_at: string;
                    window_started_at: string;
                };
                Insert: {
                    action_code: string;
                    created_at?: string;
                    organization_id: string;
                    profile_id: string;
                    request_count?: number;
                    updated_at?: string;
                    window_started_at: string;
                };
                Update: {
                    action_code?: string;
                    created_at?: string;
                    organization_id?: string;
                    profile_id?: string;
                    request_count?: number;
                    updated_at?: string;
                    window_started_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "organization_rate_limit_windows_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "organization_rate_limit_windows_profile_id_fkey";
                        "columns": [
                            "profile_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "profiles";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            organization_usage_daily: {
                Row: {
                    active_employee_count: number;
                    active_product_count: number;
                    active_store_count: number;
                    captured_at: string;
                    completed_sale_count: number;
                    completed_sales_total_minor: number;
                    customer_count: number;
                    organization_id: string;
                    pending_offline_sync_count: number;
                    usage_date: string;
                };
                Insert: {
                    active_employee_count?: number;
                    active_product_count?: number;
                    active_store_count?: number;
                    captured_at?: string;
                    completed_sale_count?: number;
                    completed_sales_total_minor?: number;
                    customer_count?: number;
                    organization_id: string;
                    pending_offline_sync_count?: number;
                    usage_date: string;
                };
                Update: {
                    active_employee_count?: number;
                    active_product_count?: number;
                    active_store_count?: number;
                    captured_at?: string;
                    completed_sale_count?: number;
                    completed_sales_total_minor?: number;
                    customer_count?: number;
                    organization_id?: string;
                    pending_offline_sync_count?: number;
                    usage_date?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "organization_usage_daily_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            organizations: {
                Row: {
                    archive_requested_at: string | null;
                    archive_requested_by_employee_id: string | null;
                    archived_at: string | null;
                    business_type: string;
                    created_at: string;
                    created_by: string;
                    currency_code: string;
                    device_management_enabled: boolean;
                    id: string;
                    name: string;
                    show_expected_cash_before_close: boolean;
                    status: string;
                    suspended_at: string | null;
                    suspension_reason: string | null;
                    timezone: string;
                    updated_at: string;
                };
                Insert: {
                    archive_requested_at?: string | null;
                    archive_requested_by_employee_id?: string | null;
                    archived_at?: string | null;
                    business_type?: string;
                    created_at?: string;
                    created_by: string;
                    currency_code?: string;
                    device_management_enabled?: boolean;
                    id?: string;
                    name: string;
                    show_expected_cash_before_close?: boolean;
                    status?: string;
                    suspended_at?: string | null;
                    suspension_reason?: string | null;
                    timezone?: string;
                    updated_at?: string;
                };
                Update: {
                    archive_requested_at?: string | null;
                    archive_requested_by_employee_id?: string | null;
                    archived_at?: string | null;
                    business_type?: string;
                    created_at?: string;
                    created_by?: string;
                    currency_code?: string;
                    device_management_enabled?: boolean;
                    id?: string;
                    name?: string;
                    show_expected_cash_before_close?: boolean;
                    status?: string;
                    suspended_at?: string | null;
                    suspension_reason?: string | null;
                    timezone?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "organizations_archive_request_actor_fkey";
                        "columns": [
                            "archive_requested_by_employee_id",
                            "id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "organizations_created_by_profile_fkey";
                        "columns": [
                            "created_by"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "profiles";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            payment_methods: {
                Row: {
                    code: string;
                    created_at: string;
                    id: string;
                    is_enabled: boolean;
                    is_loyalty_redemption: boolean;
                    name: string;
                    offline_policy: string;
                    organization_id: string;
                    payment_type: string;
                    requires_reference: boolean;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    code: string;
                    created_at?: string;
                    id?: string;
                    is_enabled?: boolean;
                    is_loyalty_redemption?: boolean;
                    name: string;
                    offline_policy?: string;
                    organization_id: string;
                    payment_type: string;
                    requires_reference?: boolean;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    code?: string;
                    created_at?: string;
                    id?: string;
                    is_enabled?: boolean;
                    is_loyalty_redemption?: boolean;
                    name?: string;
                    offline_policy?: string;
                    organization_id?: string;
                    payment_type?: string;
                    requires_reference?: boolean;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "payment_methods_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            payments: {
                Row: {
                    amount_minor: number;
                    amount_tendered_minor: number | null;
                    change_given_minor: number | null;
                    created_at: string;
                    id: string;
                    note: string | null;
                    operator_session_id: string | null;
                    organization_id: string;
                    payment_method_code_snapshot: string;
                    payment_method_id: string;
                    payment_method_name_snapshot: string;
                    payment_method_type_snapshot: string;
                    reference_number: string | null;
                    sale_id: string;
                };
                Insert: {
                    amount_minor: number;
                    amount_tendered_minor?: number | null;
                    change_given_minor?: number | null;
                    created_at?: string;
                    id?: string;
                    note?: string | null;
                    operator_session_id?: string | null;
                    organization_id: string;
                    payment_method_code_snapshot: string;
                    payment_method_id: string;
                    payment_method_name_snapshot: string;
                    payment_method_type_snapshot: string;
                    reference_number?: string | null;
                    sale_id: string;
                };
                Update: {
                    amount_minor?: number;
                    amount_tendered_minor?: number | null;
                    change_given_minor?: number | null;
                    created_at?: string;
                    id?: string;
                    note?: string | null;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    payment_method_code_snapshot?: string;
                    payment_method_id?: string;
                    payment_method_name_snapshot?: string;
                    payment_method_type_snapshot?: string;
                    reference_number?: string | null;
                    sale_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "payments_method_organization_fkey";
                        "columns": [
                            "payment_method_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "payment_methods";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "payments_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "payments_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            permissions: {
                Row: {
                    category: string;
                    code: string;
                    description: string;
                    name: string;
                };
                Insert: {
                    category: string;
                    code: string;
                    description: string;
                    name: string;
                };
                Update: {
                    category?: string;
                    code?: string;
                    description?: string;
                    name?: string;
                };
                Relationships: [
                ];
            };
            pos_access_policies: {
                Row: {
                    access_mode: string;
                    allow_shared_drawer_sales: boolean;
                    auto_lock_seconds: number;
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    lock_after_checkout: boolean;
                    lock_on_background: boolean;
                    offline_unlock_enabled: boolean;
                    offline_unlock_ttl_seconds: number;
                    operator_pin_min_length: number;
                    organization_id: string;
                    owner_quick_access_enabled: boolean;
                    pin_required: boolean;
                    policy_version: number;
                    shared_permission_profile_id: string | null;
                    store_id: string | null;
                    updated_at: string;
                    updated_by_employee_id: string;
                };
                Insert: {
                    access_mode: string;
                    allow_shared_drawer_sales?: boolean;
                    auto_lock_seconds?: number;
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    lock_after_checkout?: boolean;
                    lock_on_background?: boolean;
                    offline_unlock_enabled?: boolean;
                    offline_unlock_ttl_seconds?: number;
                    operator_pin_min_length?: number;
                    organization_id: string;
                    owner_quick_access_enabled?: boolean;
                    pin_required?: boolean;
                    policy_version?: number;
                    shared_permission_profile_id?: string | null;
                    store_id?: string | null;
                    updated_at?: string;
                    updated_by_employee_id: string;
                };
                Update: {
                    access_mode?: string;
                    allow_shared_drawer_sales?: boolean;
                    auto_lock_seconds?: number;
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    lock_after_checkout?: boolean;
                    lock_on_background?: boolean;
                    offline_unlock_enabled?: boolean;
                    offline_unlock_ttl_seconds?: number;
                    operator_pin_min_length?: number;
                    organization_id?: string;
                    owner_quick_access_enabled?: boolean;
                    pin_required?: boolean;
                    policy_version?: number;
                    shared_permission_profile_id?: string | null;
                    store_id?: string | null;
                    updated_at?: string;
                    updated_by_employee_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_access_policies_creator_fk";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_access_policies_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_access_policies_shared_profile_fk";
                        "columns": [
                            "shared_permission_profile_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_shared_permission_profiles";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_access_policies_store_fk";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_access_policies_updater_fk";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_device_sequence_receipts: {
                Row: {
                    device_id: string;
                    device_sequence: number;
                    finalized_at: string | null;
                    first_seen_at: string;
                    idempotency_key: string;
                    local_receipt_reference: string;
                    organization_id: string;
                    register_id: string;
                    state: string;
                    store_id: string;
                };
                Insert: {
                    device_id: string;
                    device_sequence: number;
                    finalized_at?: string | null;
                    first_seen_at?: string;
                    idempotency_key: string;
                    local_receipt_reference: string;
                    organization_id: string;
                    register_id: string;
                    state: string;
                    store_id: string;
                };
                Update: {
                    device_id?: string;
                    device_sequence?: number;
                    finalized_at?: string | null;
                    first_seen_at?: string;
                    idempotency_key?: string;
                    local_receipt_reference?: string;
                    organization_id?: string;
                    register_id?: string;
                    state?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_device_sequence_receipts_device_org_fkey";
                        "columns": [
                            "device_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_devices";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_device_sequence_receipts_register_org_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_device_sequence_receipts_store_org_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_device_sync_checkpoints: {
                Row: {
                    device_id: string;
                    organization_id: string;
                    server_checkpoint: number;
                    updated_at: string;
                };
                Insert: {
                    device_id: string;
                    organization_id: string;
                    server_checkpoint?: number;
                    updated_at?: string;
                };
                Update: {
                    device_id?: string;
                    organization_id?: string;
                    server_checkpoint?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_device_sync_checkpoints_device_org_fkey";
                        "columns": [
                            "device_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "pos_devices";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_device_sync_telemetry: {
                Row: {
                    anr_count: number;
                    api_average_latency_ms: number;
                    api_failure_count: number;
                    api_max_latency_ms: number;
                    app_version: string;
                    conflict_count: number;
                    connection_mode: string;
                    crash_count: number;
                    crash_window_started_at: string | null;
                    device_checkpoint: number;
                    device_id: string;
                    employee_id: string;
                    employee_name_snapshot: string;
                    failed_count: number;
                    last_anr_at: string | null;
                    last_crash_at: string | null;
                    last_heartbeat_at: string;
                    last_successful_sync_at: string | null;
                    local_database_health: string;
                    local_schema_version: number;
                    offline_since: string | null;
                    organization_id: string;
                    queue_depth: number;
                    register_id: string;
                    server_checkpoint: number;
                    store_id: string;
                    sync_average_latency_ms: number;
                    sync_max_latency_ms: number;
                    updated_at: string;
                };
                Insert: {
                    anr_count?: number;
                    api_average_latency_ms?: number;
                    api_failure_count?: number;
                    api_max_latency_ms?: number;
                    app_version: string;
                    conflict_count?: number;
                    connection_mode: string;
                    crash_count?: number;
                    crash_window_started_at?: string | null;
                    device_checkpoint?: number;
                    device_id: string;
                    employee_id: string;
                    employee_name_snapshot: string;
                    failed_count?: number;
                    last_anr_at?: string | null;
                    last_crash_at?: string | null;
                    last_heartbeat_at?: string;
                    last_successful_sync_at?: string | null;
                    local_database_health?: string;
                    local_schema_version?: number;
                    offline_since?: string | null;
                    organization_id: string;
                    queue_depth?: number;
                    register_id: string;
                    server_checkpoint?: number;
                    store_id: string;
                    sync_average_latency_ms?: number;
                    sync_max_latency_ms?: number;
                    updated_at?: string;
                };
                Update: {
                    anr_count?: number;
                    api_average_latency_ms?: number;
                    api_failure_count?: number;
                    api_max_latency_ms?: number;
                    app_version?: string;
                    conflict_count?: number;
                    connection_mode?: string;
                    crash_count?: number;
                    crash_window_started_at?: string | null;
                    device_checkpoint?: number;
                    device_id?: string;
                    employee_id?: string;
                    employee_name_snapshot?: string;
                    failed_count?: number;
                    last_anr_at?: string | null;
                    last_crash_at?: string | null;
                    last_heartbeat_at?: string;
                    last_successful_sync_at?: string | null;
                    local_database_health?: string;
                    local_schema_version?: number;
                    offline_since?: string | null;
                    organization_id?: string;
                    queue_depth?: number;
                    register_id?: string;
                    server_checkpoint?: number;
                    store_id?: string;
                    sync_average_latency_ms?: number;
                    sync_max_latency_ms?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_device_sync_telemetry_device_org_fkey";
                        "columns": [
                            "device_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "pos_devices";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_device_sync_telemetry_register_org_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_device_sync_telemetry_store_org_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_devices: {
                Row: {
                    app_version: string;
                    created_at: string;
                    id: string;
                    last_seen_at: string | null;
                    name: string;
                    organization_id: string;
                    register_id: string;
                    registered_by_employee_id: string;
                    revoked_at: string | null;
                    revoked_by_employee_id: string | null;
                    status: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    app_version?: string;
                    created_at?: string;
                    id: string;
                    last_seen_at?: string | null;
                    name: string;
                    organization_id: string;
                    register_id: string;
                    registered_by_employee_id: string;
                    revoked_at?: string | null;
                    revoked_by_employee_id?: string | null;
                    status?: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    app_version?: string;
                    created_at?: string;
                    id?: string;
                    last_seen_at?: string | null;
                    name?: string;
                    organization_id?: string;
                    register_id?: string;
                    registered_by_employee_id?: string;
                    revoked_at?: string | null;
                    revoked_by_employee_id?: string | null;
                    status?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_devices_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_devices_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_devices_registered_by_organization_fkey";
                        "columns": [
                            "registered_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_devices_revoked_by_organization_fkey";
                        "columns": [
                            "revoked_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_devices_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_favorite_tiles: {
                Row: {
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    organization_id: string;
                    position: number;
                    product_id: string;
                    store_id: string;
                    updated_at: string;
                    variant_id: string | null;
                };
                Insert: {
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    organization_id: string;
                    position: number;
                    product_id: string;
                    store_id: string;
                    updated_at?: string;
                    variant_id?: string | null;
                };
                Update: {
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    organization_id?: string;
                    position?: number;
                    product_id?: string;
                    store_id?: string;
                    updated_at?: string;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_favorite_tiles_created_by_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_favorite_tiles_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_favorite_tiles_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_favorite_tiles_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_favorite_tiles_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_operational_alerts: {
                Row: {
                    acknowledged_at: string | null;
                    acknowledged_by_employee_id: string | null;
                    alert_type: string;
                    assigned_employee_id: string;
                    assigned_employee_name: string;
                    created_at: string;
                    device_id: string;
                    diagnostic: Json;
                    escalation_channel: string;
                    first_detected_at: string;
                    id: string;
                    last_detected_at: string;
                    occurrence_count: number;
                    organization_id: string;
                    register_id: string;
                    resolved_at: string | null;
                    runbook_key: string;
                    severity: string;
                    status: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    acknowledged_at?: string | null;
                    acknowledged_by_employee_id?: string | null;
                    alert_type: string;
                    assigned_employee_id: string;
                    assigned_employee_name: string;
                    created_at?: string;
                    device_id: string;
                    diagnostic?: Json;
                    escalation_channel: string;
                    first_detected_at?: string;
                    id?: string;
                    last_detected_at?: string;
                    occurrence_count?: number;
                    organization_id: string;
                    register_id: string;
                    resolved_at?: string | null;
                    runbook_key: string;
                    severity: string;
                    status?: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    acknowledged_at?: string | null;
                    acknowledged_by_employee_id?: string | null;
                    alert_type?: string;
                    assigned_employee_id?: string;
                    assigned_employee_name?: string;
                    created_at?: string;
                    device_id?: string;
                    diagnostic?: Json;
                    escalation_channel?: string;
                    first_detected_at?: string;
                    id?: string;
                    last_detected_at?: string;
                    occurrence_count?: number;
                    organization_id?: string;
                    register_id?: string;
                    resolved_at?: string | null;
                    runbook_key?: string;
                    severity?: string;
                    status?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_operational_alerts_acknowledger_fkey";
                        "columns": [
                            "acknowledged_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operational_alerts_assignee_fkey";
                        "columns": [
                            "assigned_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operational_alerts_device_fkey";
                        "columns": [
                            "device_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_devices";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operational_alerts_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operational_alerts_register_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operational_alerts_store_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_operator_sessions: {
                Row: {
                    access_policy_id: string;
                    access_policy_version: number;
                    device_id: string;
                    employee_id: string | null;
                    expires_at: string;
                    id: string;
                    last_seen_at: string;
                    locked_at: string | null;
                    offline_grant_id: string | null;
                    opened_at: string;
                    operator_kind: string;
                    organization_id: string;
                    permission_version: number;
                    register_id: string;
                    revoke_reason: string | null;
                    revoked_at: string | null;
                    store_id: string;
                    verification_method: string;
                };
                Insert: {
                    access_policy_id: string;
                    access_policy_version: number;
                    device_id: string;
                    employee_id?: string | null;
                    expires_at: string;
                    id?: string;
                    last_seen_at?: string;
                    locked_at?: string | null;
                    offline_grant_id?: string | null;
                    opened_at?: string;
                    operator_kind: string;
                    organization_id: string;
                    permission_version: number;
                    register_id: string;
                    revoke_reason?: string | null;
                    revoked_at?: string | null;
                    store_id: string;
                    verification_method: string;
                };
                Update: {
                    access_policy_id?: string;
                    access_policy_version?: number;
                    device_id?: string;
                    employee_id?: string | null;
                    expires_at?: string;
                    id?: string;
                    last_seen_at?: string;
                    locked_at?: string | null;
                    offline_grant_id?: string | null;
                    opened_at?: string;
                    operator_kind?: string;
                    organization_id?: string;
                    permission_version?: number;
                    register_id?: string;
                    revoke_reason?: string | null;
                    revoked_at?: string | null;
                    store_id?: string;
                    verification_method?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_operator_sessions_device_fk";
                        "columns": [
                            "device_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_devices";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operator_sessions_employee_fk";
                        "columns": [
                            "employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operator_sessions_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operator_sessions_policy_fk";
                        "columns": [
                            "access_policy_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_access_policies";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operator_sessions_register_fk";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_operator_sessions_store_fk";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_shared_permission_profiles: {
                Row: {
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    permission_codes: (string)[];
                    updated_at: string;
                    updated_by_employee_id: string;
                    version: number;
                };
                Insert: {
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    permission_codes?: (string)[];
                    updated_at?: string;
                    updated_by_employee_id: string;
                    version?: number;
                };
                Update: {
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    permission_codes?: (string)[];
                    updated_at?: string;
                    updated_by_employee_id?: string;
                    version?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_shared_permission_profiles_creator_fk";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_shared_permission_profiles_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_shared_permission_profiles_updater_fk";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_sync_changes: {
                Row: {
                    changed_at: string;
                    domain: string;
                    entity_id: string | null;
                    operation: string;
                    organization_id: string;
                    revision: number;
                    store_id: string | null;
                };
                Insert: {
                    changed_at?: string;
                    domain: string;
                    entity_id?: string | null;
                    operation: string;
                    organization_id: string;
                    revision?: never;
                    store_id?: string | null;
                };
                Update: {
                    changed_at?: string;
                    domain?: string;
                    entity_id?: string | null;
                    operation?: string;
                    organization_id?: string;
                    revision?: never;
                    store_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "pos_sync_changes_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "pos_sync_changes_store_id_organization_id_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            product_components: {
                Row: {
                    component_product_id: string;
                    component_variant_id: string | null;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    product_id: string;
                    quantity_per_composite: number;
                    updated_at: string;
                };
                Insert: {
                    component_product_id: string;
                    component_variant_id?: string | null;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    quantity_per_composite: number;
                    updated_at?: string;
                };
                Update: {
                    component_product_id?: string;
                    component_variant_id?: string | null;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    quantity_per_composite?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "product_components_component_organization_fkey";
                        "columns": [
                            "component_product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_components_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_components_parent_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_components_variant_organization_fkey";
                        "columns": [
                            "component_variant_id",
                            "component_product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            product_modifier_groups: {
                Row: {
                    created_at: string;
                    modifier_group_id: string;
                    organization_id: string;
                    product_id: string;
                    sort_order: number;
                };
                Insert: {
                    created_at?: string;
                    modifier_group_id: string;
                    organization_id: string;
                    product_id: string;
                    sort_order?: number;
                };
                Update: {
                    created_at?: string;
                    modifier_group_id?: string;
                    organization_id?: string;
                    product_id?: string;
                    sort_order?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "product_modifier_groups_group_organization_fkey";
                        "columns": [
                            "modifier_group_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "modifier_groups";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_modifier_groups_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            product_store_settings: {
                Row: {
                    created_at: string;
                    is_available: boolean;
                    low_stock_level: number | null;
                    organization_id: string;
                    price_override_minor: number | null;
                    product_id: string;
                    restock_policy: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    is_available?: boolean;
                    low_stock_level?: number | null;
                    organization_id: string;
                    price_override_minor?: number | null;
                    product_id: string;
                    restock_policy?: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    is_available?: boolean;
                    low_stock_level?: number | null;
                    organization_id?: string;
                    price_override_minor?: number | null;
                    product_id?: string;
                    restock_policy?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "product_store_settings_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_store_settings_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_store_settings_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            product_units: {
                Row: {
                    created_at: string;
                    factor_to_base: number;
                    id: string;
                    is_base: boolean;
                    is_purchase_unit: boolean;
                    is_sale_unit: boolean;
                    organization_id: string;
                    product_id: string;
                    unit_code: string;
                    unit_name: string;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    factor_to_base: number;
                    id?: string;
                    is_base?: boolean;
                    is_purchase_unit?: boolean;
                    is_sale_unit?: boolean;
                    organization_id: string;
                    product_id: string;
                    unit_code: string;
                    unit_name: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    factor_to_base?: number;
                    id?: string;
                    is_base?: boolean;
                    is_purchase_unit?: boolean;
                    is_sale_unit?: boolean;
                    organization_id?: string;
                    product_id?: string;
                    unit_code?: string;
                    unit_name?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "product_units_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_units_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            product_variants: {
                Row: {
                    barcode: string | null;
                    cost_minor: number;
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    name: string;
                    option_values: Json;
                    organization_id: string;
                    price_minor: number;
                    product_id: string;
                    sku: string | null;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    barcode?: string | null;
                    cost_minor?: number;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    option_values?: Json;
                    organization_id: string;
                    price_minor: number;
                    product_id: string;
                    sku?: string | null;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    barcode?: string | null;
                    cost_minor?: number;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    option_values?: Json;
                    organization_id?: string;
                    price_minor?: number;
                    product_id?: string;
                    sku?: string | null;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "product_variants_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "product_variants_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            production_run_components: {
                Row: {
                    component_product_id: string;
                    component_variant_id: string | null;
                    cost_is_known: boolean;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    production_run_id: string;
                    quantity_consumed: number;
                    quantity_per_composite_snapshot: number;
                    total_cost_minor: number;
                    unit_cost_minor: number;
                    unit_snapshot: string;
                };
                Insert: {
                    component_product_id: string;
                    component_variant_id?: string | null;
                    cost_is_known: boolean;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    production_run_id: string;
                    quantity_consumed: number;
                    quantity_per_composite_snapshot: number;
                    total_cost_minor: number;
                    unit_cost_minor: number;
                    unit_snapshot: string;
                };
                Update: {
                    component_product_id?: string;
                    component_variant_id?: string | null;
                    cost_is_known?: boolean;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    production_run_id?: string;
                    quantity_consumed?: number;
                    quantity_per_composite_snapshot?: number;
                    total_cost_minor?: number;
                    unit_cost_minor?: number;
                    unit_snapshot?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "production_run_components_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "production_run_components_product_organization_fkey";
                        "columns": [
                            "component_product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "production_run_components_run_organization_fkey";
                        "columns": [
                            "production_run_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "production_runs";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "production_run_components_variant_product_organization_fkey";
                        "columns": [
                            "component_variant_id",
                            "component_product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            production_runs: {
                Row: {
                    composite_inventory_mode_snapshot: string;
                    cost_is_known: boolean;
                    id: string;
                    normalized_payload: Json;
                    note: string | null;
                    operation_id: string | null;
                    organization_id: string;
                    produced_at: string;
                    produced_by_employee_id: string;
                    product_id: string;
                    quantity_produced: number;
                    store_id: string;
                };
                Insert: {
                    composite_inventory_mode_snapshot?: string;
                    cost_is_known?: boolean;
                    id?: string;
                    normalized_payload: Json;
                    note?: string | null;
                    operation_id?: string | null;
                    organization_id: string;
                    produced_at?: string;
                    produced_by_employee_id: string;
                    product_id: string;
                    quantity_produced: number;
                    store_id: string;
                };
                Update: {
                    composite_inventory_mode_snapshot?: string;
                    cost_is_known?: boolean;
                    id?: string;
                    normalized_payload?: Json;
                    note?: string | null;
                    operation_id?: string | null;
                    organization_id?: string;
                    produced_at?: string;
                    produced_by_employee_id?: string;
                    product_id?: string;
                    quantity_produced?: number;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "production_runs_employee_organization_fkey";
                        "columns": [
                            "produced_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "production_runs_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "production_runs_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "production_runs_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            products: {
                Row: {
                    allow_fractional_quantity: boolean;
                    barcode: string | null;
                    category_id: string | null;
                    composite_inventory_mode: string;
                    cost_minor: number;
                    created_at: string;
                    description: string | null;
                    id: string;
                    image_url: string | null;
                    is_composite: boolean;
                    is_variable_price: boolean;
                    name: string;
                    organization_id: string;
                    price_minor: number;
                    product_type: string;
                    sku: string | null;
                    status: string;
                    track_inventory: boolean;
                    unit: string;
                    updated_at: string;
                };
                Insert: {
                    allow_fractional_quantity?: boolean;
                    barcode?: string | null;
                    category_id?: string | null;
                    composite_inventory_mode?: string;
                    cost_minor?: number;
                    created_at?: string;
                    description?: string | null;
                    id?: string;
                    image_url?: string | null;
                    is_composite?: boolean;
                    is_variable_price?: boolean;
                    name: string;
                    organization_id: string;
                    price_minor?: number;
                    product_type?: string;
                    sku?: string | null;
                    status?: string;
                    track_inventory?: boolean;
                    unit?: string;
                    updated_at?: string;
                };
                Update: {
                    allow_fractional_quantity?: boolean;
                    barcode?: string | null;
                    category_id?: string | null;
                    composite_inventory_mode?: string;
                    cost_minor?: number;
                    created_at?: string;
                    description?: string | null;
                    id?: string;
                    image_url?: string | null;
                    is_composite?: boolean;
                    is_variable_price?: boolean;
                    name?: string;
                    organization_id?: string;
                    price_minor?: number;
                    product_type?: string;
                    sku?: string | null;
                    status?: string;
                    track_inventory?: boolean;
                    unit?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "products_category_organization_fkey";
                        "columns": [
                            "category_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "categories";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "products_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            profiles: {
                Row: {
                    avatar_url: string | null;
                    created_at: string;
                    email: string;
                    full_name: string;
                    id: string;
                    phone: string | null;
                    updated_at: string;
                };
                Insert: {
                    avatar_url?: string | null;
                    created_at?: string;
                    email: string;
                    full_name?: string;
                    id: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Update: {
                    avatar_url?: string | null;
                    created_at?: string;
                    email?: string;
                    full_name?: string;
                    id?: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                ];
            };
            purchase_order_lines: {
                Row: {
                    id: string;
                    ordered_quantity: number;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    purchase_order_id: string;
                    purchase_unit_code_snapshot: string;
                    purchase_unit_factor_to_base: number;
                    received_quantity: number;
                    unit_cost_minor: number;
                    unit_snapshot: string;
                    variant_id: string | null;
                    variant_name_snapshot: string | null;
                };
                Insert: {
                    id?: string;
                    ordered_quantity: number;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    purchase_order_id: string;
                    purchase_unit_code_snapshot: string;
                    purchase_unit_factor_to_base: number;
                    received_quantity?: number;
                    unit_cost_minor?: number;
                    unit_snapshot: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Update: {
                    id?: string;
                    ordered_quantity?: number;
                    organization_id?: string;
                    product_id?: string;
                    product_name_snapshot?: string;
                    purchase_order_id?: string;
                    purchase_unit_code_snapshot?: string;
                    purchase_unit_factor_to_base?: number;
                    received_quantity?: number;
                    unit_cost_minor?: number;
                    unit_snapshot?: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "purchase_order_lines_order_organization_fkey";
                        "columns": [
                            "purchase_order_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "purchase_orders";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "purchase_order_lines_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "purchase_order_lines_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            purchase_orders: {
                Row: {
                    created_at: string;
                    created_by_employee_id: string;
                    expected_at: string | null;
                    id: string;
                    notes: string | null;
                    operation_id: string;
                    order_number: number;
                    ordered_at: string | null;
                    organization_id: string;
                    received_at: string | null;
                    received_by_employee_id: string | null;
                    requested_expected_at: string | null;
                    status: string;
                    store_id: string;
                    supplier_id: string;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    created_by_employee_id: string;
                    expected_at?: string | null;
                    id?: string;
                    notes?: string | null;
                    operation_id: string;
                    order_number: number;
                    ordered_at?: string | null;
                    organization_id: string;
                    received_at?: string | null;
                    received_by_employee_id?: string | null;
                    requested_expected_at?: string | null;
                    status?: string;
                    store_id: string;
                    supplier_id: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    created_by_employee_id?: string;
                    expected_at?: string | null;
                    id?: string;
                    notes?: string | null;
                    operation_id?: string;
                    order_number?: number;
                    ordered_at?: string | null;
                    organization_id?: string;
                    received_at?: string | null;
                    received_by_employee_id?: string | null;
                    requested_expected_at?: string | null;
                    status?: string;
                    store_id?: string;
                    supplier_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "purchase_orders_creator_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "purchase_orders_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "purchase_orders_receiver_organization_fkey";
                        "columns": [
                            "received_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "purchase_orders_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "purchase_orders_supplier_organization_fkey";
                        "columns": [
                            "supplier_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "suppliers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            receipt_delivery_requests: {
                Row: {
                    created_at: string;
                    delivered_at: string | null;
                    delivery_channel: string;
                    failed_at: string | null;
                    failure_reason: string | null;
                    id: string;
                    idempotency_key: string;
                    organization_id: string;
                    provider_message_id: string | null;
                    receipt_id: string;
                    recipient: string;
                    requested_by_employee_id: string;
                    status: string;
                };
                Insert: {
                    created_at?: string;
                    delivered_at?: string | null;
                    delivery_channel: string;
                    failed_at?: string | null;
                    failure_reason?: string | null;
                    id?: string;
                    idempotency_key: string;
                    organization_id: string;
                    provider_message_id?: string | null;
                    receipt_id: string;
                    recipient: string;
                    requested_by_employee_id: string;
                    status?: string;
                };
                Update: {
                    created_at?: string;
                    delivered_at?: string | null;
                    delivery_channel?: string;
                    failed_at?: string | null;
                    failure_reason?: string | null;
                    id?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    provider_message_id?: string | null;
                    receipt_id?: string;
                    recipient?: string;
                    requested_by_employee_id?: string;
                    status?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "receipt_delivery_requests_employee_organization_fkey";
                        "columns": [
                            "requested_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "receipt_delivery_requests_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "receipt_delivery_requests_receipt_organization_fkey";
                        "columns": [
                            "receipt_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "receipts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            receipt_settings: {
                Row: {
                    business_address: string | null;
                    business_email: string | null;
                    business_name: string;
                    business_phone: string | null;
                    business_tax_id: string | null;
                    business_website: string | null;
                    created_at: string;
                    footer_message: string;
                    header_message: string | null;
                    organization_id: string;
                    paper_width_mm: number;
                    show_cashier: boolean;
                    show_payment_details: boolean;
                    show_register: boolean;
                    show_store_address: boolean;
                    show_store_phone: boolean;
                    updated_at: string;
                };
                Insert: {
                    business_address?: string | null;
                    business_email?: string | null;
                    business_name: string;
                    business_phone?: string | null;
                    business_tax_id?: string | null;
                    business_website?: string | null;
                    created_at?: string;
                    footer_message?: string;
                    header_message?: string | null;
                    organization_id: string;
                    paper_width_mm?: number;
                    show_cashier?: boolean;
                    show_payment_details?: boolean;
                    show_register?: boolean;
                    show_store_address?: boolean;
                    show_store_phone?: boolean;
                    updated_at?: string;
                };
                Update: {
                    business_address?: string | null;
                    business_email?: string | null;
                    business_name?: string;
                    business_phone?: string | null;
                    business_tax_id?: string | null;
                    business_website?: string | null;
                    created_at?: string;
                    footer_message?: string;
                    header_message?: string | null;
                    organization_id?: string;
                    paper_width_mm?: number;
                    show_cashier?: boolean;
                    show_payment_details?: boolean;
                    show_register?: boolean;
                    show_store_address?: boolean;
                    show_store_phone?: boolean;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "receipt_settings_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            receipts: {
                Row: {
                    id: string;
                    issued_at: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    receipt_layout_snapshot: Json | null;
                    receipt_number: number;
                    sale_id: string;
                };
                Insert: {
                    id?: string;
                    issued_at?: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    receipt_layout_snapshot?: Json | null;
                    receipt_number: number;
                    sale_id: string;
                };
                Update: {
                    id?: string;
                    issued_at?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    receipt_layout_snapshot?: Json | null;
                    receipt_number?: number;
                    sale_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "receipts_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "receipts_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            refund_items: {
                Row: {
                    created_at: string;
                    id: string;
                    line_total_minor: number;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    quantity: number;
                    refund_id: string;
                    returned_to_stock: boolean;
                    sale_item_id: string;
                    sku_snapshot: string | null;
                    unit_price_minor: number;
                    unit_snapshot: string;
                    valuation_basis_minor: number | null;
                    variant_id: string | null;
                    variant_name_snapshot: string | null;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    line_total_minor: number;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    quantity: number;
                    refund_id: string;
                    returned_to_stock?: boolean;
                    sale_item_id: string;
                    sku_snapshot?: string | null;
                    unit_price_minor: number;
                    unit_snapshot: string;
                    valuation_basis_minor?: number | null;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    line_total_minor?: number;
                    organization_id?: string;
                    product_id?: string;
                    product_name_snapshot?: string;
                    quantity?: number;
                    refund_id?: string;
                    returned_to_stock?: boolean;
                    sale_item_id?: string;
                    sku_snapshot?: string | null;
                    unit_price_minor?: number;
                    unit_snapshot?: string;
                    valuation_basis_minor?: number | null;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "refund_items_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_items_refund_organization_fkey";
                        "columns": [
                            "refund_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "refunds";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_items_sale_item_id_fkey";
                        "columns": [
                            "sale_item_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sale_items";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_items_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            refund_payments: {
                Row: {
                    amount_minor: number;
                    created_at: string;
                    id: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    payment_method_code_snapshot: string;
                    payment_method_id: string;
                    payment_method_name_snapshot: string;
                    payment_method_type_snapshot: string;
                    reference_number: string | null;
                    refund_id: string;
                };
                Insert: {
                    amount_minor: number;
                    created_at?: string;
                    id?: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    payment_method_code_snapshot: string;
                    payment_method_id: string;
                    payment_method_name_snapshot: string;
                    payment_method_type_snapshot: string;
                    reference_number?: string | null;
                    refund_id: string;
                };
                Update: {
                    amount_minor?: number;
                    created_at?: string;
                    id?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    payment_method_code_snapshot?: string;
                    payment_method_id?: string;
                    payment_method_name_snapshot?: string;
                    payment_method_type_snapshot?: string;
                    reference_number?: string | null;
                    refund_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "refund_payments_method_organization_fkey";
                        "columns": [
                            "payment_method_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "payment_methods";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_payments_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_payments_refund_organization_fkey";
                        "columns": [
                            "refund_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "refunds";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            refund_requests: {
                Row: {
                    actor_employee_id: string;
                    completed_at: string | null;
                    created_at: string;
                    id: string;
                    idempotency_key: string;
                    operator_session_id: string | null;
                    organization_id: string;
                    refund_id: string | null;
                    register_id: string | null;
                    request_payload: Json;
                    state: string;
                    store_id: string | null;
                };
                Insert: {
                    actor_employee_id: string;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    idempotency_key: string;
                    operator_session_id?: string | null;
                    organization_id: string;
                    refund_id?: string | null;
                    register_id?: string | null;
                    request_payload: Json;
                    state?: string;
                    store_id?: string | null;
                };
                Update: {
                    actor_employee_id?: string;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    idempotency_key?: string;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    refund_id?: string | null;
                    register_id?: string | null;
                    request_payload?: Json;
                    state?: string;
                    store_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "refund_requests_actor_organization_fkey";
                        "columns": [
                            "actor_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_requests_operator_scope_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_requests_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_requests_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_requests_refund_organization_fkey";
                        "columns": [
                            "refund_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "refunds";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_requests_register_scope_fk";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refund_requests_store_scope_fk";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            refunds: {
                Row: {
                    completed_at: string;
                    created_at: string;
                    currency_code: string;
                    id: string;
                    loyalty_payment_id: string | null;
                    loyalty_points_restored: number;
                    loyalty_value_restored_minor: number;
                    operator_session_id: string | null;
                    organization_id: string;
                    reason: string;
                    refund_number: number;
                    refunded_by_employee_id: string;
                    register_id: string;
                    sale_id: string;
                    shift_id: string | null;
                    status: string;
                    store_id: string;
                    total_minor: number;
                };
                Insert: {
                    completed_at?: string;
                    created_at?: string;
                    currency_code: string;
                    id?: string;
                    loyalty_payment_id?: string | null;
                    loyalty_points_restored?: number;
                    loyalty_value_restored_minor?: number;
                    operator_session_id?: string | null;
                    organization_id: string;
                    reason: string;
                    refund_number: number;
                    refunded_by_employee_id: string;
                    register_id: string;
                    sale_id: string;
                    shift_id?: string | null;
                    status?: string;
                    store_id: string;
                    total_minor?: number;
                };
                Update: {
                    completed_at?: string;
                    created_at?: string;
                    currency_code?: string;
                    id?: string;
                    loyalty_payment_id?: string | null;
                    loyalty_points_restored?: number;
                    loyalty_value_restored_minor?: number;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    reason?: string;
                    refund_number?: number;
                    refunded_by_employee_id?: string;
                    register_id?: string;
                    sale_id?: string;
                    shift_id?: string | null;
                    status?: string;
                    store_id?: string;
                    total_minor?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "refunds_employee_organization_fkey";
                        "columns": [
                            "refunded_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_loyalty_payment_id_fkey";
                        "columns": [
                            "loyalty_payment_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "payments";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_shift_organization_fkey";
                        "columns": [
                            "shift_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "shifts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "refunds_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            registers: {
                Row: {
                    code: string;
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    name: string;
                    organization_id: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    code: string;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    organization_id: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    code?: string;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    organization_id?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "registers_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "registers_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            role_permissions: {
                Row: {
                    created_at: string;
                    organization_id: string;
                    permission_code: string;
                    role_id: string;
                };
                Insert: {
                    created_at?: string;
                    organization_id: string;
                    permission_code: string;
                    role_id: string;
                };
                Update: {
                    created_at?: string;
                    organization_id?: string;
                    permission_code?: string;
                    role_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "role_permissions_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "role_permissions_permission_code_fkey";
                        "columns": [
                            "permission_code"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "permissions";
                        "referencedColumns": [
                            "code"
                        ];
                    },
                    {
                        "foreignKeyName": "role_permissions_role_organization_fkey";
                        "columns": [
                            "role_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "roles";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            roles: {
                Row: {
                    code: string;
                    created_at: string;
                    description: string | null;
                    id: string;
                    is_system: boolean;
                    name: string;
                    organization_id: string;
                    updated_at: string;
                };
                Insert: {
                    code: string;
                    created_at?: string;
                    description?: string | null;
                    id?: string;
                    is_system?: boolean;
                    name: string;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    code?: string;
                    created_at?: string;
                    description?: string | null;
                    id?: string;
                    is_system?: boolean;
                    name?: string;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "roles_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            sale_exchanges: {
                Row: {
                    created_at: string;
                    id: string;
                    idempotency_key: string;
                    linked_by_employee_id: string;
                    organization_id: string;
                    refund_id: string;
                    replacement_sale_id: string;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    idempotency_key: string;
                    linked_by_employee_id: string;
                    organization_id: string;
                    refund_id: string;
                    replacement_sale_id: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    idempotency_key?: string;
                    linked_by_employee_id?: string;
                    organization_id?: string;
                    refund_id?: string;
                    replacement_sale_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "sale_exchanges_employee_organization_fkey";
                        "columns": [
                            "linked_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sale_exchanges_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "sale_exchanges_refund_organization_fkey";
                        "columns": [
                            "refund_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "refunds";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sale_exchanges_replacement_sale_organization_fkey";
                        "columns": [
                            "replacement_sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            sale_items: {
                Row: {
                    cogs_minor: number;
                    created_at: string;
                    discount_minor: number;
                    id: string;
                    item_note: string | null;
                    line_total_minor: number;
                    modifier_total_minor: number;
                    modifiers_snapshot: Json;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    quantity: number;
                    sale_id: string;
                    sku_snapshot: string | null;
                    tax_minor: number;
                    unit_cost_minor: number;
                    unit_price_minor: number;
                    unit_snapshot: string;
                    variant_id: string | null;
                    variant_name_snapshot: string | null;
                };
                Insert: {
                    cogs_minor?: number;
                    created_at?: string;
                    discount_minor?: number;
                    id?: string;
                    item_note?: string | null;
                    line_total_minor: number;
                    modifier_total_minor?: number;
                    modifiers_snapshot?: Json;
                    organization_id: string;
                    product_id: string;
                    product_name_snapshot: string;
                    quantity: number;
                    sale_id: string;
                    sku_snapshot?: string | null;
                    tax_minor?: number;
                    unit_cost_minor?: number;
                    unit_price_minor: number;
                    unit_snapshot: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Update: {
                    cogs_minor?: number;
                    created_at?: string;
                    discount_minor?: number;
                    id?: string;
                    item_note?: string | null;
                    line_total_minor?: number;
                    modifier_total_minor?: number;
                    modifiers_snapshot?: Json;
                    organization_id?: string;
                    product_id?: string;
                    product_name_snapshot?: string;
                    quantity?: number;
                    sale_id?: string;
                    sku_snapshot?: string | null;
                    tax_minor?: number;
                    unit_cost_minor?: number;
                    unit_price_minor?: number;
                    unit_snapshot?: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "sale_items_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sale_items_sale_organization_fkey";
                        "columns": [
                            "sale_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "sales";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sale_items_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            sales: {
                Row: {
                    cashier_employee_id: string | null;
                    cashier_name_snapshot: string;
                    completed_at: string;
                    created_at: string;
                    currency_code: string;
                    customer_id: string | null;
                    dining_option_id: string | null;
                    dining_option_name_snapshot: string | null;
                    discount_id: string | null;
                    discount_minor: number;
                    discount_name_snapshot: string | null;
                    id: string;
                    loyalty_points_earned: number;
                    loyalty_points_redeemed: number;
                    loyalty_redemption_minor: number;
                    open_ticket_id: string | null;
                    operator_kind: string | null;
                    operator_label_snapshot: string | null;
                    operator_session_id: string | null;
                    organization_id: string;
                    organization_name_snapshot: string;
                    register_id: string;
                    register_name_snapshot: string;
                    shift_id: string | null;
                    status: string;
                    store_id: string;
                    store_name_snapshot: string;
                    subtotal_minor: number;
                    tax_is_inclusive: boolean;
                    tax_minor: number;
                    tax_name_snapshot: string | null;
                    tax_rate_id: string | null;
                    total_minor: number;
                };
                Insert: {
                    cashier_employee_id?: string | null;
                    cashier_name_snapshot: string;
                    completed_at?: string;
                    created_at?: string;
                    currency_code: string;
                    customer_id?: string | null;
                    dining_option_id?: string | null;
                    dining_option_name_snapshot?: string | null;
                    discount_id?: string | null;
                    discount_minor?: number;
                    discount_name_snapshot?: string | null;
                    id?: string;
                    loyalty_points_earned?: number;
                    loyalty_points_redeemed?: number;
                    loyalty_redemption_minor?: number;
                    open_ticket_id?: string | null;
                    operator_kind?: string | null;
                    operator_label_snapshot?: string | null;
                    operator_session_id?: string | null;
                    organization_id: string;
                    organization_name_snapshot: string;
                    register_id: string;
                    register_name_snapshot: string;
                    shift_id?: string | null;
                    status?: string;
                    store_id: string;
                    store_name_snapshot: string;
                    subtotal_minor?: number;
                    tax_is_inclusive?: boolean;
                    tax_minor?: number;
                    tax_name_snapshot?: string | null;
                    tax_rate_id?: string | null;
                    total_minor?: number;
                };
                Update: {
                    cashier_employee_id?: string | null;
                    cashier_name_snapshot?: string;
                    completed_at?: string;
                    created_at?: string;
                    currency_code?: string;
                    customer_id?: string | null;
                    dining_option_id?: string | null;
                    dining_option_name_snapshot?: string | null;
                    discount_id?: string | null;
                    discount_minor?: number;
                    discount_name_snapshot?: string | null;
                    id?: string;
                    loyalty_points_earned?: number;
                    loyalty_points_redeemed?: number;
                    loyalty_redemption_minor?: number;
                    open_ticket_id?: string | null;
                    operator_kind?: string | null;
                    operator_label_snapshot?: string | null;
                    operator_session_id?: string | null;
                    organization_id?: string;
                    organization_name_snapshot?: string;
                    register_id?: string;
                    register_name_snapshot?: string;
                    shift_id?: string | null;
                    status?: string;
                    store_id?: string;
                    store_name_snapshot?: string;
                    subtotal_minor?: number;
                    tax_is_inclusive?: boolean;
                    tax_minor?: number;
                    tax_name_snapshot?: string | null;
                    tax_rate_id?: string | null;
                    total_minor?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "sales_cashier_organization_fkey";
                        "columns": [
                            "cashier_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_customer_organization_fkey";
                        "columns": [
                            "customer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "customers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_dining_option_organization_fkey";
                        "columns": [
                            "dining_option_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "dining_options";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_discount_organization_fkey";
                        "columns": [
                            "discount_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "discounts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_open_ticket_organization_fkey";
                        "columns": [
                            "open_ticket_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "open_tickets";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_operator_session_fk";
                        "columns": [
                            "operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_shift_organization_fkey";
                        "columns": [
                            "shift_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "shifts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "sales_tax_rate_organization_fkey";
                        "columns": [
                            "tax_rate_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "tax_rates";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            shifts: {
                Row: {
                    closed_at: string | null;
                    closed_by_employee_id: string | null;
                    closing_note: string | null;
                    closing_operator_session_id: string | null;
                    counted_cash_minor: number | null;
                    created_at: string;
                    difference_minor: number | null;
                    expected_cash_minor: number | null;
                    id: string;
                    opened_at: string;
                    opened_by_employee_id: string;
                    opening_cash_minor: number;
                    opening_note: string | null;
                    opening_operator_session_id: string | null;
                    organization_id: string;
                    register_id: string;
                    status: string;
                    store_id: string;
                };
                Insert: {
                    closed_at?: string | null;
                    closed_by_employee_id?: string | null;
                    closing_note?: string | null;
                    closing_operator_session_id?: string | null;
                    counted_cash_minor?: number | null;
                    created_at?: string;
                    difference_minor?: number | null;
                    expected_cash_minor?: number | null;
                    id?: string;
                    opened_at?: string;
                    opened_by_employee_id: string;
                    opening_cash_minor?: number;
                    opening_note?: string | null;
                    opening_operator_session_id?: string | null;
                    organization_id: string;
                    register_id: string;
                    status?: string;
                    store_id: string;
                };
                Update: {
                    closed_at?: string | null;
                    closed_by_employee_id?: string | null;
                    closing_note?: string | null;
                    closing_operator_session_id?: string | null;
                    counted_cash_minor?: number | null;
                    created_at?: string;
                    difference_minor?: number | null;
                    expected_cash_minor?: number | null;
                    id?: string;
                    opened_at?: string;
                    opened_by_employee_id?: string;
                    opening_cash_minor?: number;
                    opening_note?: string | null;
                    opening_operator_session_id?: string | null;
                    organization_id?: string;
                    register_id?: string;
                    status?: string;
                    store_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "shifts_closed_by_organization_fkey";
                        "columns": [
                            "closed_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "shifts_closing_operator_session_fk";
                        "columns": [
                            "closing_operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "shifts_opened_by_organization_fkey";
                        "columns": [
                            "opened_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "shifts_opening_operator_session_fk";
                        "columns": [
                            "opening_operator_session_id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "pos_operator_sessions";
                        "referencedColumns": [
                            "id",
                            "organization_id",
                            "store_id",
                            "register_id"
                        ];
                    },
                    {
                        "foreignKeyName": "shifts_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "shifts_register_organization_fkey";
                        "columns": [
                            "register_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "registers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "shifts_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            smart_menu_categories: {
                Row: {
                    category_id: string;
                    created_at: string;
                    organization_id: string;
                    smart_menu_id: string;
                    sort_order: number;
                };
                Insert: {
                    category_id: string;
                    created_at?: string;
                    organization_id: string;
                    smart_menu_id: string;
                    sort_order?: number;
                };
                Update: {
                    category_id?: string;
                    created_at?: string;
                    organization_id?: string;
                    smart_menu_id?: string;
                    sort_order?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "smart_menu_categories_category_organization_fkey";
                        "columns": [
                            "category_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "categories";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "smart_menu_categories_menu_organization_fkey";
                        "columns": [
                            "smart_menu_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "smart_menus";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            smart_menu_products: {
                Row: {
                    created_at: string;
                    organization_id: string;
                    product_id: string;
                    smart_menu_id: string;
                    sort_order: number;
                };
                Insert: {
                    created_at?: string;
                    organization_id: string;
                    product_id: string;
                    smart_menu_id: string;
                    sort_order?: number;
                };
                Update: {
                    created_at?: string;
                    organization_id?: string;
                    product_id?: string;
                    smart_menu_id?: string;
                    sort_order?: number;
                };
                Relationships: [
                    {
                        "foreignKeyName": "smart_menu_products_menu_organization_fkey";
                        "columns": [
                            "smart_menu_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "smart_menus";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "smart_menu_products_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            smart_menus: {
                Row: {
                    created_at: string;
                    created_by_employee_id: string | null;
                    id: string;
                    is_enabled: boolean;
                    organization_id: string;
                    show_images: boolean;
                    show_modifiers: boolean;
                    show_prices: boolean;
                    show_unavailable: boolean;
                    show_variants: boolean;
                    store_id: string;
                    updated_at: string;
                    updated_by_employee_id: string | null;
                };
                Insert: {
                    created_at?: string;
                    created_by_employee_id?: string | null;
                    id?: string;
                    is_enabled?: boolean;
                    organization_id: string;
                    show_images?: boolean;
                    show_modifiers?: boolean;
                    show_prices?: boolean;
                    show_unavailable?: boolean;
                    show_variants?: boolean;
                    store_id: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Update: {
                    created_at?: string;
                    created_by_employee_id?: string | null;
                    id?: string;
                    is_enabled?: boolean;
                    organization_id?: string;
                    show_images?: boolean;
                    show_modifiers?: boolean;
                    show_prices?: boolean;
                    show_unavailable?: boolean;
                    show_variants?: boolean;
                    store_id?: string;
                    updated_at?: string;
                    updated_by_employee_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "smart_menus_created_by_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "smart_menus_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "smart_menus_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "smart_menus_updated_by_organization_fkey";
                        "columns": [
                            "updated_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_request_discrepancies: {
                Row: {
                    id: string;
                    note: string;
                    organization_id: string;
                    reported_at: string;
                    reported_by_employee_id: string;
                    short_quantity: number;
                    stock_request_id: string;
                    stock_request_line_id: string;
                    stock_transfer_line_id: string;
                };
                Insert: {
                    id?: string;
                    note: string;
                    organization_id: string;
                    reported_at?: string;
                    reported_by_employee_id: string;
                    short_quantity: number;
                    stock_request_id: string;
                    stock_request_line_id: string;
                    stock_transfer_line_id: string;
                };
                Update: {
                    id?: string;
                    note?: string;
                    organization_id?: string;
                    reported_at?: string;
                    reported_by_employee_id?: string;
                    short_quantity?: number;
                    stock_request_id?: string;
                    stock_request_line_id?: string;
                    stock_transfer_line_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_request_discrepancies_employee_organization_fkey";
                        "columns": [
                            "reported_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_request_discrepancies_request_line_organization_fkey";
                        "columns": [
                            "stock_request_line_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_request_lines";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_request_discrepancies_request_organization_fkey";
                        "columns": [
                            "stock_request_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_requests";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_request_discrepancies_transfer_line_organization_fkey";
                        "columns": [
                            "stock_transfer_line_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_transfer_lines";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_request_lines: {
                Row: {
                    approved_quantity: number;
                    dispatched_quantity: number;
                    id: string;
                    organization_id: string;
                    picked_quantity: number;
                    product_id: string;
                    product_name_snapshot: string;
                    received_quantity: number;
                    requested_quantity: number;
                    short_quantity: number;
                    stock_request_id: string;
                    unit_snapshot: string;
                    variant_id: string | null;
                    variant_name_snapshot: string | null;
                };
                Insert: {
                    approved_quantity?: number;
                    dispatched_quantity?: number;
                    id?: string;
                    organization_id: string;
                    picked_quantity?: number;
                    product_id: string;
                    product_name_snapshot: string;
                    received_quantity?: number;
                    requested_quantity: number;
                    short_quantity?: number;
                    stock_request_id: string;
                    unit_snapshot: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Update: {
                    approved_quantity?: number;
                    dispatched_quantity?: number;
                    id?: string;
                    organization_id?: string;
                    picked_quantity?: number;
                    product_id?: string;
                    product_name_snapshot?: string;
                    received_quantity?: number;
                    requested_quantity?: number;
                    short_quantity?: number;
                    stock_request_id?: string;
                    unit_snapshot?: string;
                    variant_id?: string | null;
                    variant_name_snapshot?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_request_lines_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_request_lines_request_organization_fkey";
                        "columns": [
                            "stock_request_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_requests";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_request_lines_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_requests: {
                Row: {
                    approved_at: string | null;
                    approved_by_employee_id: string | null;
                    cancelled_at: string | null;
                    cancelled_by_employee_id: string | null;
                    created_at: string;
                    dispatched_at: string | null;
                    dispatched_by_employee_id: string | null;
                    id: string;
                    note: string | null;
                    operation_id: string;
                    organization_id: string;
                    picked_at: string | null;
                    picked_by_employee_id: string | null;
                    received_at: string | null;
                    received_by_employee_id: string | null;
                    request_number: number;
                    requested_at: string;
                    requested_by_employee_id: string;
                    requesting_store_id: string;
                    source_warehouse_id: string;
                    status: string;
                    updated_at: string;
                };
                Insert: {
                    approved_at?: string | null;
                    approved_by_employee_id?: string | null;
                    cancelled_at?: string | null;
                    cancelled_by_employee_id?: string | null;
                    created_at?: string;
                    dispatched_at?: string | null;
                    dispatched_by_employee_id?: string | null;
                    id?: string;
                    note?: string | null;
                    operation_id: string;
                    organization_id: string;
                    picked_at?: string | null;
                    picked_by_employee_id?: string | null;
                    received_at?: string | null;
                    received_by_employee_id?: string | null;
                    request_number: number;
                    requested_at?: string;
                    requested_by_employee_id: string;
                    requesting_store_id: string;
                    source_warehouse_id: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    approved_at?: string | null;
                    approved_by_employee_id?: string | null;
                    cancelled_at?: string | null;
                    cancelled_by_employee_id?: string | null;
                    created_at?: string;
                    dispatched_at?: string | null;
                    dispatched_by_employee_id?: string | null;
                    id?: string;
                    note?: string | null;
                    operation_id?: string;
                    organization_id?: string;
                    picked_at?: string | null;
                    picked_by_employee_id?: string | null;
                    received_at?: string | null;
                    received_by_employee_id?: string | null;
                    request_number?: number;
                    requested_at?: string;
                    requested_by_employee_id?: string;
                    requesting_store_id?: string;
                    source_warehouse_id?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_requests_approved_by_organization_fkey";
                        "columns": [
                            "approved_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_cancelled_by_organization_fkey";
                        "columns": [
                            "cancelled_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_dispatched_by_organization_fkey";
                        "columns": [
                            "dispatched_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_picked_by_organization_fkey";
                        "columns": [
                            "picked_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_received_by_organization_fkey";
                        "columns": [
                            "received_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_requested_by_organization_fkey";
                        "columns": [
                            "requested_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_store_organization_fkey";
                        "columns": [
                            "requesting_store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_requests_warehouse_organization_fkey";
                        "columns": [
                            "source_warehouse_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "supply_chain_warehouses";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_transfer_lines: {
                Row: {
                    id: string;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    received_quantity: number;
                    short_quantity: number;
                    stock_request_line_id: string | null;
                    stock_transfer_id: string;
                    unit_cost_is_known: boolean;
                    unit_cost_minor: number;
                    variant_id: string | null;
                };
                Insert: {
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    received_quantity?: number;
                    short_quantity?: number;
                    stock_request_line_id?: string | null;
                    stock_transfer_id: string;
                    unit_cost_is_known?: boolean;
                    unit_cost_minor?: number;
                    variant_id?: string | null;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    quantity?: number;
                    received_quantity?: number;
                    short_quantity?: number;
                    stock_request_line_id?: string | null;
                    stock_transfer_id?: string;
                    unit_cost_is_known?: boolean;
                    unit_cost_minor?: number;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_transfer_lines_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_lines_request_line_organization_fkey";
                        "columns": [
                            "stock_request_line_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_request_lines";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_lines_transfer_organization_fkey";
                        "columns": [
                            "stock_transfer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_transfers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_lines_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_transfer_receipt_lines: {
                Row: {
                    id: string;
                    organization_id: string;
                    quantity_received: number;
                    stock_transfer_line_id: string;
                    stock_transfer_receipt_id: string;
                };
                Insert: {
                    id?: string;
                    organization_id: string;
                    quantity_received: number;
                    stock_transfer_line_id: string;
                    stock_transfer_receipt_id: string;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    quantity_received?: number;
                    stock_transfer_line_id?: string;
                    stock_transfer_receipt_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_transfer_receipt_lines_line_organization_fkey";
                        "columns": [
                            "stock_transfer_line_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_transfer_lines";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_receipt_lines_receipt_organization_fkey";
                        "columns": [
                            "stock_transfer_receipt_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_transfer_receipts";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_transfer_receipts: {
                Row: {
                    destination_store_id: string;
                    id: string;
                    note: string | null;
                    operation_id: string;
                    operation_payload: Json;
                    organization_id: string;
                    receipt_number: number;
                    received_at: string;
                    received_by_employee_id: string;
                    stock_transfer_id: string;
                };
                Insert: {
                    destination_store_id: string;
                    id?: string;
                    note?: string | null;
                    operation_id: string;
                    operation_payload: Json;
                    organization_id: string;
                    receipt_number: number;
                    received_at?: string;
                    received_by_employee_id: string;
                    stock_transfer_id: string;
                };
                Update: {
                    destination_store_id?: string;
                    id?: string;
                    note?: string | null;
                    operation_id?: string;
                    operation_payload?: Json;
                    organization_id?: string;
                    receipt_number?: number;
                    received_at?: string;
                    received_by_employee_id?: string;
                    stock_transfer_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_transfer_receipts_employee_organization_fkey";
                        "columns": [
                            "received_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_receipts_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_receipts_store_organization_fkey";
                        "columns": [
                            "destination_store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfer_receipts_transfer_organization_fkey";
                        "columns": [
                            "stock_transfer_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stock_transfers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_transfers: {
                Row: {
                    completed_at: string;
                    destination_store_id: string;
                    id: string;
                    note: string | null;
                    operation_id: string;
                    organization_id: string;
                    received_at: string | null;
                    received_by_employee_id: string | null;
                    source_store_id: string;
                    status: string;
                    stock_request_id: string | null;
                    transfer_number: number;
                    transferred_by_employee_id: string;
                };
                Insert: {
                    completed_at?: string;
                    destination_store_id: string;
                    id?: string;
                    note?: string | null;
                    operation_id: string;
                    organization_id: string;
                    received_at?: string | null;
                    received_by_employee_id?: string | null;
                    source_store_id: string;
                    status?: string;
                    stock_request_id?: string | null;
                    transfer_number: number;
                    transferred_by_employee_id: string;
                };
                Update: {
                    completed_at?: string;
                    destination_store_id?: string;
                    id?: string;
                    note?: string | null;
                    operation_id?: string;
                    organization_id?: string;
                    received_at?: string | null;
                    received_by_employee_id?: string | null;
                    source_store_id?: string;
                    status?: string;
                    stock_request_id?: string | null;
                    transfer_number?: number;
                    transferred_by_employee_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stock_transfers_destination_organization_fkey";
                        "columns": [
                            "destination_store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfers_employee_organization_fkey";
                        "columns": [
                            "transferred_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfers_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfers_receiver_organization_fkey";
                        "columns": [
                            "received_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfers_request_organization_fkey";
                        "columns": [
                            "stock_request_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "stock_requests";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "stock_transfers_source_organization_fkey";
                        "columns": [
                            "source_store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            store_payment_methods: {
                Row: {
                    created_at: string;
                    is_enabled: boolean;
                    organization_id: string;
                    payment_method_id: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    is_enabled?: boolean;
                    organization_id: string;
                    payment_method_id: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    is_enabled?: boolean;
                    organization_id?: string;
                    payment_method_id?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "store_payment_methods_method_organization_fkey";
                        "columns": [
                            "payment_method_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "payment_methods";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "store_payment_methods_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stores: {
                Row: {
                    address: string | null;
                    code: string;
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    name: string;
                    organization_id: string;
                    phone: string | null;
                    updated_at: string;
                };
                Insert: {
                    address?: string | null;
                    code: string;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    organization_id: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Update: {
                    address?: string | null;
                    code?: string;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    organization_id?: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "stores_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            supplier_return_lines: {
                Row: {
                    id: string;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    supplier_return_id: string;
                    unit_cost_minor: number;
                    variant_id: string | null;
                };
                Insert: {
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    supplier_return_id: string;
                    unit_cost_minor: number;
                    variant_id?: string | null;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    quantity?: number;
                    supplier_return_id?: string;
                    unit_cost_minor?: number;
                    variant_id?: string | null;
                };
                Relationships: [
                    {
                        "foreignKeyName": "supplier_return_lines_product_organization_fkey";
                        "columns": [
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "products";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "supplier_return_lines_return_organization_fkey";
                        "columns": [
                            "supplier_return_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "supplier_returns";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "supplier_return_lines_variant_product_organization_fkey";
                        "columns": [
                            "variant_id",
                            "product_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "product_variants";
                        "referencedColumns": [
                            "id",
                            "product_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            supplier_returns: {
                Row: {
                    id: string;
                    note: string | null;
                    operation_id: string | null;
                    organization_id: string;
                    returned_at: string;
                    returned_by_employee_id: string;
                    store_id: string;
                    supplier_id: string;
                };
                Insert: {
                    id?: string;
                    note?: string | null;
                    operation_id?: string | null;
                    organization_id: string;
                    returned_at?: string;
                    returned_by_employee_id: string;
                    store_id: string;
                    supplier_id: string;
                };
                Update: {
                    id?: string;
                    note?: string | null;
                    operation_id?: string | null;
                    organization_id?: string;
                    returned_at?: string;
                    returned_by_employee_id?: string;
                    store_id?: string;
                    supplier_id?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "supplier_returns_employee_organization_fkey";
                        "columns": [
                            "returned_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "supplier_returns_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "supplier_returns_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "supplier_returns_supplier_organization_fkey";
                        "columns": [
                            "supplier_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "suppliers";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            suppliers: {
                Row: {
                    address: string | null;
                    contact_name: string | null;
                    created_at: string;
                    email: string | null;
                    id: string;
                    is_active: boolean;
                    lead_time_days: number;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    phone: string | null;
                    updated_at: string;
                };
                Insert: {
                    address?: string | null;
                    contact_name?: string | null;
                    created_at?: string;
                    email?: string | null;
                    id?: string;
                    is_active?: boolean;
                    lead_time_days?: number;
                    name: string;
                    notes?: string | null;
                    organization_id: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Update: {
                    address?: string | null;
                    contact_name?: string | null;
                    created_at?: string;
                    email?: string | null;
                    id?: string;
                    is_active?: boolean;
                    lead_time_days?: number;
                    name?: string;
                    notes?: string | null;
                    organization_id?: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "suppliers_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            supply_chain_warehouses: {
                Row: {
                    code: string;
                    created_at: string;
                    created_by_employee_id: string;
                    id: string;
                    is_active: boolean;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    code: string;
                    created_at?: string;
                    created_by_employee_id: string;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    notes?: string | null;
                    organization_id: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    code?: string;
                    created_at?: string;
                    created_by_employee_id?: string;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    notes?: string | null;
                    organization_id?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "supply_chain_warehouses_creator_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "supply_chain_warehouses_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "supply_chain_warehouses_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": true;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            tax_rates: {
                Row: {
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    is_default: boolean;
                    is_inclusive: boolean;
                    name: string;
                    organization_id: string;
                    rate_bps: number;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    is_default?: boolean;
                    is_inclusive?: boolean;
                    name: string;
                    organization_id: string;
                    rate_bps: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    is_default?: boolean;
                    is_inclusive?: boolean;
                    name?: string;
                    organization_id?: string;
                    rate_bps?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "tax_rates_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            ticket_templates: {
                Row: {
                    created_at: string;
                    created_by_employee_id: string;
                    dining_option_id: string | null;
                    id: string;
                    is_active: boolean;
                    label: string;
                    note: string | null;
                    organization_id: string;
                    sort_order: number;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    created_by_employee_id: string;
                    dining_option_id?: string | null;
                    id?: string;
                    is_active?: boolean;
                    label: string;
                    note?: string | null;
                    organization_id: string;
                    sort_order?: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    created_by_employee_id?: string;
                    dining_option_id?: string | null;
                    id?: string;
                    is_active?: boolean;
                    label?: string;
                    note?: string | null;
                    organization_id?: string;
                    sort_order?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "ticket_templates_creator_organization_fkey";
                        "columns": [
                            "created_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "ticket_templates_dining_option_organization_fkey";
                        "columns": [
                            "dining_option_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "dining_options";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "ticket_templates_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    }
                ];
            };
            time_clock_entries: {
                Row: {
                    clock_in_note: string | null;
                    clock_in_request_id: string | null;
                    clock_in_verification_method: string;
                    clock_out_note: string | null;
                    clock_out_request_id: string | null;
                    clock_out_verification_method: string | null;
                    clocked_in_at: string;
                    clocked_in_by_employee_id: string;
                    clocked_out_at: string | null;
                    clocked_out_by_employee_id: string | null;
                    created_at: string;
                    employee_id: string;
                    id: string;
                    organization_id: string;
                    store_id: string;
                    updated_at: string;
                };
                Insert: {
                    clock_in_note?: string | null;
                    clock_in_request_id?: string | null;
                    clock_in_verification_method?: string;
                    clock_out_note?: string | null;
                    clock_out_request_id?: string | null;
                    clock_out_verification_method?: string | null;
                    clocked_in_at?: string;
                    clocked_in_by_employee_id: string;
                    clocked_out_at?: string | null;
                    clocked_out_by_employee_id?: string | null;
                    created_at?: string;
                    employee_id: string;
                    id?: string;
                    organization_id: string;
                    store_id: string;
                    updated_at?: string;
                };
                Update: {
                    clock_in_note?: string | null;
                    clock_in_request_id?: string | null;
                    clock_in_verification_method?: string;
                    clock_out_note?: string | null;
                    clock_out_request_id?: string | null;
                    clock_out_verification_method?: string | null;
                    clocked_in_at?: string;
                    clocked_in_by_employee_id?: string;
                    clocked_out_at?: string | null;
                    clocked_out_by_employee_id?: string | null;
                    created_at?: string;
                    employee_id?: string;
                    id?: string;
                    organization_id?: string;
                    store_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        "foreignKeyName": "time_clock_entries_clocked_in_by_organization_fkey";
                        "columns": [
                            "clocked_in_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "time_clock_entries_clocked_out_by_organization_fkey";
                        "columns": [
                            "clocked_out_by_employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "time_clock_entries_employee_organization_fkey";
                        "columns": [
                            "employee_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "employees";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        "foreignKeyName": "time_clock_entries_organization_id_fkey";
                        "columns": [
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "organizations";
                        "referencedColumns": [
                            "id"
                        ];
                    },
                    {
                        "foreignKeyName": "time_clock_entries_store_organization_fkey";
                        "columns": [
                            "store_id",
                            "organization_id"
                        ];
                        "isOneToOne": false;
                        "referencedRelation": "stores";
                        "referencedColumns": [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
        };
        Views: {
            [_ in never]: never;
        };
        Functions: {
            accept_employee_invitation: {
                Args: {
                    invitation_token_hash: string | null;
                };
                Returns: string;
            };
            account_access_v1: {
                Args: {
                    target_command: string | null;
                };
                Returns: Json;
            };
            account_checkout_resolution_v1: {
                Args: {
                    target_organization_id: string | null;
                    input: Json | null;
                };
                Returns: Json;
            };
            account_discount_approval_v1: {
                Args: {
                    target_organization_id: string | null;
                    input: Json | null;
                };
                Returns: Json;
            };
            acknowledge_pos_operational_alert: {
                Args: {
                    target_organization_id: string | null;
                    target_alert_id: string | null;
                };
                Returns: ({
                    acknowledged_at: string;
                    alert_id: string;
                    status: string;
                })[];
            };
            acquire_pos_shift_custody: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                };
                Returns: ({
                    acquired_at: string;
                    device_id: string;
                    shift_id: string;
                    state: string;
                })[];
            };
            add_loyalty_card_stamp: {
                Args: {
                    target_organization_id: string | null;
                    target_loyalty_card_id: string | null;
                    target_reason: string | null;
                    target_sale_id?: string | null;
                    target_idempotency_key?: string | null;
                };
                Returns: ({
                    card_id: string;
                    stamp_count: number;
                    stamp_target: number;
                    status: string;
                    was_replayed: boolean;
                })[];
            };
            adjust_customer_loyalty_points: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                    target_points_delta: number | null;
                    target_reason: string | null;
                };
                Returns: ({
                    loyalty_points: number;
                    loyalty_transaction_id: string;
                })[];
            };
            adjust_inventory: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                    target_variant_id: string | null;
                    target_quantity_delta: number | null;
                    target_movement_type: string | null;
                    target_reason: string | null;
                    target_approval_request_id?: string | null;
                };
                Returns: string;
            };
            approve_inventory_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_transfer_id: string | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            approve_manager_approval: {
                Args: {
                    target_organization_id: string | null;
                    target_approval_request_id: string | null;
                    target_approver_employee_number: string | null;
                    target_pin: string | null;
                };
                Returns: ({
                    approval_request_id: string;
                    approved_at: string;
                })[];
            };
            approve_stock_request: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_request_id: string | null;
                    target_lines: Json | null;
                };
                Returns: undefined;
            };
            bootstrap_organization: {
                Args: {
                    organization_name: string | null;
                    store_name: string | null;
                    register_name: string | null;
                    currency_code?: string | null;
                    timezone_name?: string | null;
                };
                Returns: ({
                    organization_id: string;
                    register_id: string;
                    store_id: string;
                })[];
            };
            bootstrap_organization_v2: {
                Args: {
                    organization_name: string | null;
                    store_name: string | null;
                    register_name: string | null;
                    currency_code?: string | null;
                    timezone_name?: string | null;
                    business_type?: string | null;
                };
                Returns: ({
                    organization_id: string;
                    register_id: string;
                    store_id: string;
                })[];
            };
            cancel_inventory_count: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_id: string | null;
                    target_note?: string | null;
                };
                Returns: undefined;
            };
            cancel_inventory_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_transfer_id: string | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            cancel_open_ticket: {
                Args: never;
                Returns: undefined;
            };
            cancel_purchase_order: {
                Args: {
                    target_organization_id: string | null;
                    target_purchase_order_id: string | null;
                    target_note?: string | null;
                };
                Returns: string;
            };
            change_employee_lifecycle: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_action: string | null;
                    target_reason: string | null;
                };
                Returns: string;
            };
            change_pos_device_register: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                };
                Returns: ({
                    device_id: string;
                    last_seen_at: string;
                    register_id: string;
                    status: string;
                    store_id: string;
                })[];
            };
            checkout_advanced_sale: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_payments: Json | null;
                    target_customer_id: string | null;
                    target_loyalty_redemption_points: number | null;
                    target_discount_id: string | null;
                    target_tax_rate_id: string | null;
                    target_dining_option_id: string | null;
                    target_open_ticket_id: string | null;
                };
                Returns: ({
                    change_minor: number;
                    payment_summary: Json;
                    receipt_number: number;
                    sale_id: string;
                    total_minor: number;
                    was_replayed: boolean;
                })[];
            };
            checkout_advanced_sale_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_payments: Json | null;
                    target_customer_id: string | null;
                    target_loyalty_redemption_points: number | null;
                    target_discount_id: string | null;
                    target_tax_rate_id: string | null;
                    target_dining_option_id: string | null;
                    target_open_ticket_id: string | null;
                    target_approval_request_id: string | null;
                    target_expected_total_minor: number | null;
                };
                Returns: ({
                    change_minor: number;
                    payment_summary: Json;
                    receipt_number: number;
                    sale_id: string;
                    total_minor: number;
                    was_replayed: boolean;
                })[];
            };
            checkout_cash_sale: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_cash_tendered_minor: number | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                };
                Returns: ({
                    cash_tendered_minor: number;
                    change_minor: number;
                    receipt_number: number;
                    sale_id: string;
                    total_minor: number;
                    was_replayed: boolean;
                })[];
            };
            checkout_pos_station_cash_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_cash_method_id: string | null;
                    target_tendered_minor: number | null;
                };
                Returns: Json;
            };
            checkout_pos_station_cash_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_cash_method_id: string | null;
                    target_tendered_minor: number | null;
                    target_expected_total_minor: number | null;
                };
                Returns: Json;
            };
            checkout_pos_station_cash_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_cash_method_id: string | null;
                    target_tendered_minor: number | null;
                    target_expected_total_minor: number | null;
                    target_pricing: Json | null;
                };
                Returns: Json;
            };
            checkout_pos_station_cash_v4: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_cash_method_id: string | null;
                    target_tendered_minor: number | null;
                    target_expected_total_minor: number | null;
                    target_pricing: Json | null;
                    target_approval_request_id: string | null;
                };
                Returns: Json;
            };
            checkout_sale: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_payments: Json | null;
                };
                Returns: ({
                    change_minor: number;
                    payment_summary: Json;
                    receipt_number: number;
                    sale_id: string;
                    total_minor: number;
                    was_replayed: boolean;
                })[];
            } | {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_payments: Json | null;
                    target_customer_id: string | null;
                    target_loyalty_redemption_points: number | null;
                };
                Returns: ({
                    change_minor: number;
                    payment_summary: Json;
                    receipt_number: number;
                    sale_id: string;
                    total_minor: number;
                    was_replayed: boolean;
                })[];
            };
            claim_loyalty_card_reward: {
                Args: {
                    target_organization_id: string | null;
                    target_loyalty_card_id: string | null;
                    target_reason: string | null;
                    target_sale_id?: string | null;
                    target_idempotency_key?: string | null;
                };
                Returns: ({
                    card_id: string;
                    status: string;
                    was_replayed: boolean;
                })[];
            };
            clock_in_employee: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_clock_in_note?: string | null;
                };
                Returns: ({
                    clocked_in_at: string;
                    clocked_out_at: string;
                    entry_id: string;
                    store_id: string;
                    was_replayed: boolean;
                })[];
            };
            clock_in_employee_with_pin: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_employee_id: string | null;
                    target_pin: string | null;
                    target_request_id: string | null;
                };
                Returns: ({
                    clocked_in_at: string;
                    clocked_out_at: string;
                    employee_id: string;
                    employee_name: string;
                    entry_id: string;
                    message: string;
                    register_id: string;
                    register_name: string;
                    result_code: string;
                    shift_id: string;
                    shift_opened_at: string;
                    store_id: string;
                    store_name: string;
                    was_replayed: boolean;
                })[];
            };
            clock_out_employee: {
                Args: {
                    target_organization_id: string | null;
                    target_clock_out_note?: string | null;
                };
                Returns: ({
                    clocked_in_at: string;
                    clocked_out_at: string;
                    entry_id: string;
                    store_id: string;
                })[];
            };
            clock_out_employee_with_pin: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_pin: string | null;
                    target_request_id: string | null;
                };
                Returns: ({
                    clocked_in_at: string;
                    clocked_out_at: string;
                    employee_id: string;
                    employee_name: string;
                    entry_id: string;
                    message: string;
                    register_id: string;
                    register_name: string;
                    result_code: string;
                    shift_id: string;
                    shift_opened_at: string;
                    store_id: string;
                    store_name: string;
                    was_replayed: boolean;
                })[];
            };
            close_pos_station_outage_permit_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_permit_id: string | null;
                    target_events: Json | null;
                    target_total_minor: number | null;
                };
                Returns: Json;
            };
            close_pos_station_shift_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_shift_id: string | null;
                    target_counted_cash_minor: number | null;
                    target_closing_note: string | null;
                };
                Returns: Json;
            };
            close_register_shift: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                    target_counted_cash_minor: number | null;
                    target_closing_note: string | null;
                };
                Returns: ({
                    closed_at: string;
                    counted_cash_minor: number;
                    difference_minor: number;
                    expected_cash_minor: number;
                    shift_id: string;
                })[];
            };
            close_register_shift_mobile: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                    target_counted_cash_minor: number | null;
                    target_closing_note: string | null;
                    target_local_high_water: number | null;
                    target_finalization_token: string | null;
                };
                Returns: ({
                    closed: boolean;
                    closed_at: string;
                    counted_cash_minor: number;
                    difference_minor: number;
                    expected_cash_minor: number;
                    shift_id: string;
                    was_replayed: boolean;
                })[];
            };
            complete_organization_export: {
                Args: {
                    target_export_session_id: string | null;
                    target_record_count: number | null;
                    target_manifest: Json | null;
                };
                Returns: Json;
            };
            create_catalog_product: {
                Args: {
                    target_organization_id: string | null;
                    target_category_id: string | null;
                    target_name: string | null;
                    target_description: string | null;
                    target_product_type: string | null;
                    target_sku: string | null;
                    target_barcode: string | null;
                    target_price_minor: number | null;
                    target_cost_minor: number | null;
                    target_track_inventory: boolean | null;
                    target_unit: string | null;
                    target_store_ids: (string)[] | null;
                    target_variants: Json | null;
                };
                Returns: string;
            };
            create_catalog_product_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_category_id: string | null;
                    target_name: string | null;
                    target_description: string | null;
                    target_product_type: string | null;
                    target_sku: string | null;
                    target_barcode: string | null;
                    target_price_minor: number | null;
                    target_cost_minor: number | null;
                    target_track_inventory: boolean | null;
                    target_unit: string | null;
                    target_store_ids: (string)[] | null;
                    target_variants: Json | null;
                    target_image_url: string | null;
                    target_is_variable_price: boolean | null;
                    target_allow_fractional_quantity: boolean | null;
                };
                Returns: string;
            };
            create_catalog_product_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_category_id: string | null;
                    target_name: string | null;
                    target_description: string | null;
                    target_product_type: string | null;
                    target_sku: string | null;
                    target_barcode: string | null;
                    target_price_minor: number | null;
                    target_cost_minor: number | null;
                    target_track_inventory: boolean | null;
                    target_unit: string | null;
                    target_store_ids: (string)[] | null;
                    target_variants: Json | null;
                    target_image_url: string | null;
                    target_is_variable_price: boolean | null;
                    target_allow_fractional_quantity: boolean | null;
                    target_composite_inventory_mode: string | null;
                };
                Returns: string;
            };
            create_custom_role: {
                Args: {
                    target_organization_id: string | null;
                    role_name: string | null;
                    role_code: string | null;
                    role_description: string | null;
                    permission_codes: (string)[] | null;
                };
                Returns: string;
            };
            create_customer_segment: {
                Args: {
                    target_organization_id: string | null;
                    target_name: string | null;
                    target_description?: string | null;
                };
                Returns: string;
            };
            create_direct_stock_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_source_store_id: string | null;
                    target_destination_store_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            create_inventory_adjustment_reason: {
                Args: {
                    target_organization_id: string | null;
                    target_code: string | null;
                    target_name: string | null;
                    target_movement_type: string | null;
                };
                Returns: string;
            };
            create_inventory_count_batch: {
                Args: {
                    target_organization_id: string | null;
                    target_name: string | null;
                    target_note: string | null;
                    target_store_ids: (string)[] | null;
                    target_count_mode: string | null;
                    target_sort_mode: string | null;
                    target_include_zero_stock: boolean | null;
                };
                Returns: string;
            };
            create_inventory_count_plan_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_note: string | null;
                    target_count_mode: string | null;
                    target_scope_type: string | null;
                    target_selected_items: Json | null;
                    target_sort_mode: string | null;
                    target_include_zero_stock: boolean | null;
                    target_scope_reference_id?: string | null;
                };
                Returns: string;
            };
            create_inventory_transfer_draft: {
                Args: {
                    target_organization_id: string | null;
                    target_source_store_id: string | null;
                    target_destination_store_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            create_product_unit: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_unit_code: string | null;
                    target_unit_name: string | null;
                    target_factor_to_base: number | null;
                    target_is_sale_unit: boolean | null;
                    target_is_purchase_unit: boolean | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            create_purchase_order_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_supplier_id: string | null;
                    target_notes: string | null;
                    target_lines: Json | null;
                    target_operation_id: string | null;
                    target_expected_at?: string | null;
                };
                Returns: string;
            };
            create_stock_request: {
                Args: {
                    target_organization_id: string | null;
                    target_requesting_store_id: string | null;
                    target_source_warehouse_id: string | null;
                    target_note: string | null;
                    target_lines: Json | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            create_store_scoped_payment_method: {
                Args: {
                    target_organization_id: string | null;
                    target_name: string | null;
                    target_code: string | null;
                    target_payment_type: string | null;
                    target_requires_reference: boolean | null;
                    target_store_ids: (string)[] | null;
                };
                Returns: string;
            };
            create_supplier: {
                Args: {
                    target_organization_id: string | null;
                    target_name: string | null;
                    target_contact_name: string | null;
                    target_email: string | null;
                    target_phone: string | null;
                    target_address: string | null;
                    target_notes: string | null;
                };
                Returns: string;
            };
            create_supply_chain_warehouse: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_code: string | null;
                    target_name: string | null;
                    target_notes: string | null;
                };
                Returns: string;
            };
            current_profile_id: {
                Args: Record<PropertyKey, never>;
                Returns: string;
            };
            decide_manager_approval: {
                Args: {
                    target_organization_id: string | null;
                    target_approval_request_id: string | null;
                    target_decision: string | null;
                };
                Returns: ({
                    approval_request_id: string;
                    decided_at: string;
                    decision: string;
                })[];
            };
            delete_catalog_product_if_eligible: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_confirmation_name: string | null;
                };
                Returns: string;
            };
            delete_employee_if_eligible: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_confirmation_number: string | null;
                };
                Returns: string;
            };
            delete_product_unit: {
                Args: {
                    target_organization_id: string | null;
                    target_unit_id: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            delete_unused_setup_record: {
                Args: {
                    target_organization_id: string | null;
                    target_record_type: string | null;
                    target_record_id: string | null;
                    target_confirmation_name: string | null;
                };
                Returns: string;
            };
            dispatch_inventory_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_transfer_id: string | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            dispatch_stock_request: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_request_id: string | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            end_pos_operator_session_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_action: string | null;
                    target_reason?: string | null;
                };
                Returns: Json;
            };
            ensure_current_identity_profile: {
                Args: {
                    target_email: string | null;
                    target_full_name?: string | null;
                };
                Returns: string;
            };
            finalize_pos_device_sequence: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_device_sequence: number | null;
                    target_idempotency_key: string | null;
                    target_final_state: string | null;
                };
                Returns: ({
                    server_checkpoint: number;
                })[];
            };
            generate_catalog_identifiers: {
                Args: {
                    target_organization_id: string | null;
                    target_product_name: string | null;
                };
                Returns: ({
                    barcode: string;
                    sku: string;
                })[];
            };
            get_attendance_employees: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                };
                Returns: ({
                    clocked_in_at: string;
                    employee_id: string;
                    employee_name: string;
                    employee_number: string;
                    entry_id: string;
                    entry_store_id: string;
                    entry_store_name: string;
                    pin_is_set: boolean;
                })[];
            };
            get_catalog_costs: {
                Args: {
                    target_organization_id: string | null;
                    requested_product_ids?: (string)[] | null;
                };
                Returns: ({
                    cost_minor: number;
                    product_id: string;
                    variant_id: string;
                })[];
            };
            get_catalog_workspace_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    requested_needs?: (string)[] | null;
                };
                Returns: Json;
            };
            get_checkout_stock_warning: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                };
                Returns: number;
            } | {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_sale_id: string | null;
                };
                Returns: number;
            };
            get_current_time_clock_entry: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    clocked_in_at: string;
                    entry_id: string;
                    store_id: string;
                })[];
            };
            get_current_workspace_authorization_v1: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_customer_display_bootstrap: {
                Args: {
                    target_access_token_hash: string | null;
                };
                Returns: Json;
            };
            get_customer_display_management_sessions: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    created_at: string;
                    last_published_at: string;
                    register_id: string;
                })[];
            };
            get_customer_display_receipt: {
                Args: {
                    target_access_token_hash: string | null;
                    target_sale_id: string | null;
                };
                Returns: Json;
            };
            get_customer_loyalty_card_events: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                };
                Returns: ({
                    card_code: string;
                    created_at: string;
                    event_id: string;
                    event_type: string;
                    loyalty_card_id: string;
                    reason: string;
                    sale_id: string;
                    stamp_count_after: number;
                    stamp_count_before: number;
                    stamp_delta: number;
                })[];
            };
            get_customer_loyalty_cards: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                };
                Returns: ({
                    card_code: string;
                    card_id: string;
                    deactivated_at: string;
                    deactivation_reason: string;
                    expires_at: string;
                    issued_at: string;
                    stamp_count: number;
                    stamp_target: number;
                    status: string;
                })[];
            };
            get_customer_purchase_history: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                    target_limit: number | null;
                };
                Returns: ({
                    completed_at: string;
                    currency_code: string;
                    loyalty_points_earned: number;
                    loyalty_points_redeemed: number;
                    receipt_number: number;
                    sale_id: string;
                    store_name: string;
                    total_minor: number;
                })[];
            };
            get_customer_summary: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                };
                Returns: ({
                    average_sale_minor: number;
                    customer_id: string;
                    full_name: string;
                    last_purchase_at: string;
                    lifetime_spend_minor: number;
                    loyalty_points: number;
                    sale_count: number;
                    status: string;
                })[];
            };
            get_dashboard_operational_snapshot: {
                Args: {
                    target_organization_id: string | null;
                    target_start_date: string | null;
                    target_end_date: string | null;
                    target_store_id?: string | null;
                };
                Returns: Json;
            };
            get_dashboard_readiness_snapshot_v1: {
                Args: {
                    target_organization_id: string | null;
                    include_inventory?: boolean | null;
                };
                Returns: Json;
            };
            get_dashboard_snapshot: {
                Args: {
                    target_organization_id: string | null;
                    target_start_date: string | null;
                    target_end_date: string | null;
                    target_store_id?: string | null;
                };
                Returns: Json;
            };
            get_employee_management_detail: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                };
                Returns: Json;
            };
            get_inventory_activity_reference_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                    target_product_id?: string | null;
                    target_variant_id?: string | null;
                    requested_movement_ids?: (string)[] | null;
                    requested_limit?: number | null;
                    requested_needs?: (string)[] | null;
                };
                Returns: Json;
            };
            get_inventory_count_awareness: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    count_number: number;
                    counted_quantity: number;
                    expected_quantity: number;
                    inventory_count_id: string;
                    last_counted_at: string;
                    product_id: string;
                    store_id: string;
                    variant_id: string;
                })[];
            };
            get_inventory_count_batch_documents_workspace_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_batch_ids: (string)[] | null;
                };
                Returns: ({
                    inventory_count_batch_id: string;
                    inventory_count_id: string;
                    store_id: string;
                })[];
            };
            get_inventory_count_batches_workspace_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_limit?: number | null;
                };
                Returns: ({
                    batch_number: number;
                    created_at: string;
                    id: string;
                    name: string;
                    note: string;
                    updated_at: string;
                })[];
            };
            get_inventory_count_lines_workspace_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_ids: (string)[] | null;
                };
                Returns: ({
                    barcode_snapshot: string;
                    category_name_snapshot: string;
                    counted_at: string;
                    counted_quantity: number;
                    expected_quantity: number;
                    id: string;
                    inventory_count_id: string;
                    line_sort_order: number;
                    product_id: string;
                    product_name_snapshot: string;
                    reconciled_expected_quantity: number;
                    sku_snapshot: string;
                    unit_snapshot: string;
                    variant_id: string;
                    variant_name_snapshot: string;
                })[];
            };
            get_inventory_count_suppliers: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    id: string;
                    name: string;
                })[];
            };
            get_inventory_counts_workspace_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids?: (string)[] | null;
                    target_limit?: number | null;
                };
                Returns: ({
                    completed_at: string;
                    count_mode: string;
                    count_number: number;
                    id: string;
                    include_zero_stock: boolean;
                    note: string;
                    scope_reference_id: string;
                    scope_type: string;
                    sort_mode: string;
                    started_at: string;
                    started_by_employee_id: string;
                    status: string;
                    store_id: string;
                    updated_at: string;
                })[];
            };
            get_inventory_health_awareness: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    count_number: number;
                    count_recommended: boolean;
                    counted_quantity: number;
                    days_since_count: number;
                    expected_quantity: number;
                    inventory_count_id: string;
                    last_counted_at: string;
                    product_id: string;
                    store_id: string;
                    variant_id: string;
                })[];
            };
            get_inventory_movement_costs: {
                Args: {
                    target_organization_id: string | null;
                    requested_movement_ids: (string)[] | null;
                };
                Returns: ({
                    id: string;
                    unit_cost_minor: number;
                    value_delta_minor: number;
                })[];
            };
            get_inventory_purchasing_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids?: (string)[] | null;
                    requested_needs?: (string)[] | null;
                };
                Returns: Json;
            };
            get_inventory_schema_contract: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_inventory_stock_page: {
                Args: {
                    target_organization_id: string | null;
                    requested_store_id?: string | null;
                    requested_search?: string | null;
                    requested_category_id?: string | null;
                    requested_status?: string | null;
                    requested_restock_policy?: string | null;
                    requested_sort?: string | null;
                    requested_page?: number | null;
                    requested_page_size?: number | null;
                };
                Returns: ({
                    active_product_count: number;
                    average_cost_minor: number;
                    barcode: string;
                    category_id: string;
                    category_name: string;
                    in_stock_count: number;
                    is_available: boolean;
                    level_id: string;
                    low_count: number;
                    negative_count: number;
                    out_of_stock_count: number;
                    product_id: string;
                    product_name: string;
                    quantity: number;
                    reorder_point: number;
                    restock_policy: string;
                    sku: string;
                    store_id: string;
                    store_name: string;
                    total_count: number;
                    unit: string;
                    updated_at: string;
                    variant_id: string;
                    variant_name: string;
                })[];
            };
            get_inventory_valuation: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    average_cost_minor: number;
                    product_id: string;
                    quantity: number;
                    store_id: string;
                    value_minor: number;
                    variant_id: string;
                })[];
            };
            get_inventory_valuation_reference_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_inventory_workspace_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids?: (string)[] | null;
                    requested_needs?: (string)[] | null;
                    requested_activity_from?: string | null;
                    requested_activity_to?: string | null;
                    requested_activity_movement_type?: string | null;
                    requested_activity_source_type?: string | null;
                    requested_activity_source_id?: string | null;
                    requested_activity_limit?: number | null;
                    requested_activity_offset?: number | null;
                };
                Returns: Json;
            };
            get_kitchen_orders: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                };
                Returns: ({
                    completed_at: string;
                    created_at: string;
                    dining_option_name: string;
                    items: Json;
                    kitchen_order_id: string;
                    order_label: string;
                    order_note: string;
                    order_number: number;
                    priority: string;
                    ready_at: string;
                    started_at: string;
                    status: string;
                    store_id: string;
                    store_name: string;
                })[];
            };
            get_kitchen_station_routes: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    category_id: string;
                    category_name: string;
                    station: string;
                })[];
            };
            get_management_workspace_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    requested_needs?: (string)[] | null;
                };
                Returns: Json;
            };
            get_organization_export_page: {
                Args: {
                    target_export_session_id: string | null;
                    target_section: string | null;
                    target_after_id?: string | null;
                };
                Returns: Json;
            };
            get_organization_readiness_access: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_organization_recovery_snapshot: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_organization_usage_snapshot: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_pos_access_policy_configuration_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                };
                Returns: Json;
            };
            get_pos_bootstrap_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids: (string)[] | null;
                    target_employee_id: string | null;
                };
                Returns: Json;
            };
            get_pos_bootstrap_core_v2: {
                Args: {
                    target_organization_id?: string | null;
                };
                Returns: Json;
            };
            get_pos_catalog_product_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                };
                Returns: Json;
            };
            get_pos_catalog_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_mode?: string | null;
                    target_query?: string | null;
                    target_category_id?: string | null;
                    target_offset?: number | null;
                    target_limit?: number | null;
                };
                Returns: Json;
            };
            get_pos_customer_display_sessions: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    realtime_topic: string;
                    register_id: string;
                })[];
            };
            get_pos_customer_display_sessions_with_ids: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    realtime_topic: string;
                    register_id: string;
                    session_id: string;
                })[];
            };
            get_pos_device_sync_checkpoint: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                };
                Returns: ({
                    device_id: string;
                    next_expected_sequence: number;
                    server_checkpoint: number;
                    updated_at: string;
                })[];
            };
            get_pos_favorite_items: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                };
                Returns: ({
                    allow_fractional_quantity: boolean;
                    barcode: string;
                    category_id: string;
                    image_url: string;
                    is_variable_price: boolean;
                    price_minor: number;
                    product_id: string;
                    product_name: string;
                    sku: string;
                    unit: string;
                    variant_id: string;
                    variant_name: string;
                })[];
            };
            get_pos_incoming_stock_transfers: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    destination_store_id: string;
                    destination_store_name: string;
                    lines: Json;
                    note: string;
                    source_store_id: string;
                    source_store_name: string;
                    status: string;
                    stock_request_id: string;
                    transfer_id: string;
                    transfer_number: number;
                })[];
            };
            get_pos_live_state_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                    target_register_id?: string | null;
                };
                Returns: Json;
            };
            get_pos_modifiers_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                };
                Returns: Json;
            };
            get_pos_open_tickets: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                };
                Returns: ({
                    assigned_employee_id: string;
                    cart: Json;
                    customer_email: string;
                    customer_full_name: string;
                    customer_id: string;
                    customer_loyalty_points: number;
                    customer_number: number;
                    customer_phone: string;
                    dining_option_id: string;
                    label: string;
                    loyalty_card_code: string;
                    note: string;
                    ticket_id: string;
                    updated_at: string;
                })[];
            };
            get_pos_outage_settings_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                };
                Returns: Json;
            };
            get_pos_product_modifiers: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                };
                Returns: ({
                    group_id: string;
                    group_name: string;
                    max_selections: number;
                    min_selections: number;
                    options: Json;
                })[];
            } | {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                };
                Returns: ({
                    group_id: string;
                    group_name: string;
                    max_selections: number;
                    min_selections: number;
                    options: Json;
                })[];
            };
            get_pos_receipt_detail: {
                Args: {
                    target_organization_id: string | null;
                    target_receipt_id: string | null;
                };
                Returns: Json;
            };
            get_pos_receipt_history: {
                Args: {
                    target_organization_id: string | null;
                    target_query?: string | null;
                    target_before_receipt_number?: number | null;
                    target_limit?: number | null;
                };
                Returns: ({
                    cashier_name: string;
                    currency_code: string;
                    has_refundable_quantity: boolean;
                    issued_at: string;
                    payment_methods: Json;
                    receipt_id: string;
                    receipt_number: number;
                    refund_count: number;
                    refund_total_minor: number;
                    register_id: string;
                    register_name: string;
                    sale_id: string;
                    store_id: string;
                    store_name: string;
                    total_minor: number;
                })[];
            };
            get_pos_recent_items: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_limit?: number | null;
                };
                Returns: ({
                    allow_fractional_quantity: boolean;
                    barcode: string;
                    category_id: string;
                    image_url: string;
                    is_variable_price: boolean;
                    price_minor: number;
                    product_id: string;
                    product_name: string;
                    sku: string;
                    unit: string;
                    variant_id: string;
                    variant_name: string;
                })[];
            };
            get_pos_reference_bundle_v2: {
                Args: {
                    target_organization_id?: string | null;
                };
                Returns: Json;
            };
            get_pos_shared_mode_control_v1: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_pos_shared_pin_status_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                };
                Returns: Json;
            };
            get_pos_shared_profile_configuration_v1: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            get_pos_shift_operational_summary: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                };
                Returns: Json;
            };
            get_pos_station_bootstrap_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                };
                Returns: Json;
            };
            get_pos_station_cash_catalog_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_search?: string | null;
                    target_limit?: number | null;
                };
                Returns: Json;
            };
            get_pos_station_cash_catalog_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_search: string | null;
                    target_browse: Json | null;
                };
                Returns: Json;
            };
            get_pos_station_cash_catalog_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_search: string | null;
                    target_browse: Json | null;
                };
                Returns: Json;
            };
            get_pos_station_cash_catalog_v4: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_search: string | null;
                    target_browse: Json | null;
                };
                Returns: Json;
            };
            get_pos_station_cash_catalog_v5: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_search: string | null;
                    target_browse: Json | null;
                };
                Returns: Json;
            };
            get_pos_station_cash_checkout_outcome_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_idempotency_key: string | null;
                };
                Returns: Json;
            };
            get_pos_station_offline_workspace_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                };
                Returns: Json;
            };
            get_pos_station_outage_recovery_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_permit_id?: string | null;
                };
                Returns: Json;
            };
            get_pos_station_receipt_detail_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_receipt_id: string | null;
                };
                Returns: Json;
            };
            get_pos_station_shift_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                };
                Returns: Json;
            };
            get_pos_sync_change_window: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_after_revision: number | null;
                    target_limit: number | null;
                };
                Returns: ({
                    domain: string;
                    entity_id: string;
                    operation: string;
                    revision: number;
                    store_id: string;
                })[];
            };
            get_pos_sync_customer: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_customer_id: string | null;
                };
                Returns: Json;
            };
            get_pos_sync_resnapshot_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                };
                Returns: Json;
            };
            get_pos_sync_retention_state: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                };
                Returns: ({
                    current_revision: number;
                    retained_after_revision: number;
                })[];
            };
            get_pos_sync_revision: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                };
                Returns: ({
                    current_revision: number;
                })[];
            };
            get_pos_ticket_assignees: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                };
                Returns: ({
                    employee_id: string;
                    full_name: string;
                })[];
            };
            get_public_smart_menu: {
                Args: {
                    target_menu_id: string | null;
                };
                Returns: Json;
            };
            get_purchase_order_line_costs: {
                Args: {
                    target_organization_id: string | null;
                    requested_purchase_order_line_ids: (string)[] | null;
                };
                Returns: ({
                    id: string;
                    unit_cost_minor: number;
                })[];
            };
            get_receipt_detail_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_receipt_id: string | null;
                    include_reprint_extensions?: boolean | null;
                    include_refund_methods?: boolean | null;
                };
                Returns: Json;
            };
            get_reports_snapshot: {
                Args: {
                    target_organization_id: string | null;
                    target_start_date: string | null;
                    target_end_date: string | null;
                    target_store_id?: string | null;
                };
                Returns: Json;
            };
            get_reports_store_reference_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids?: (string)[] | null;
                };
                Returns: Json;
            };
            get_shift_audit_history: {
                Args: {
                    target_organization_id: string | null;
                    target_limit?: number | null;
                };
                Returns: ({
                    closed_at: string;
                    closing_note: string;
                    counted_cash_minor: number;
                    difference_minor: number;
                    expected_cash_minor: number;
                    opened_at: string;
                    opened_by_employee_id: string;
                    opened_by_name: string;
                    opening_cash_minor: number;
                    opening_note: string;
                    register_id: string;
                    shift_id: string;
                    store_id: string;
                })[];
            };
            get_shift_audit_report: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                };
                Returns: Json;
            };
            get_shift_audit_report_internal: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                };
                Returns: Json;
            };
            get_shift_audit_report_internal_pre_tso8_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                };
                Returns: Json;
            };
            get_shift_cash_summary: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                };
                Returns: ({
                    cash_refunds_minor: number;
                    cash_sales_minor: number;
                    expected_cash_minor: number;
                    opening_cash_minor: number;
                    pay_ins_minor: number;
                    pay_outs_minor: number;
                    shift_id: string;
                    status: string;
                })[];
            };
            get_time_clock_workspace_bundle_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids: (string)[] | null;
                    target_store_id?: string | null;
                    target_employee_id?: string | null;
                    target_start?: string | null;
                    target_end?: string | null;
                    include_attendance?: boolean | null;
                };
                Returns: Json;
            };
            import_catalog_products_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_store_ids: (string)[] | null;
                    target_rows: Json | null;
                };
                Returns: number;
            };
            import_customers_csv: {
                Args: {
                    target_organization_id: string | null;
                    target_rows: Json | null;
                };
                Returns: number;
            };
            import_inventory_adjustments_csv: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_reason_code: string | null;
                    target_rows: Json | null;
                };
                Returns: number;
            } | {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_reason_code: string | null;
                    target_rows: Json | null;
                    target_operation_id: string | null;
                    target_approval_request_id?: string | null;
                };
                Returns: number;
            };
            import_inventory_count_lines: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_id: string | null;
                    target_rows: Json | null;
                };
                Returns: number;
            };
            import_suppliers_csv: {
                Args: {
                    target_organization_id: string | null;
                    target_rows: Json | null;
                };
                Returns: number;
            };
            issue_loyalty_card: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                    target_card_code: string | null;
                    target_verification_token: string | null;
                    target_replaces_card_id?: string | null;
                    target_reason?: string | null;
                };
                Returns: ({
                    card_code: string;
                    card_id: string;
                    stamp_count: number;
                    stamp_target: number;
                    status: string;
                })[];
            };
            issue_pos_station_outage_permit_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_process_nonce: string | null;
                    target_permit_id: string | null;
                    target_grant_expires_at: string | null;
                };
                Returns: Json;
            };
            link_sale_exchange: {
                Args: {
                    target_organization_id: string | null;
                    target_refund_id: string | null;
                    target_replacement_receipt_number: number | null;
                    target_idempotency_key: string | null;
                };
                Returns: ({
                    exchange_id: string;
                    replacement_receipt_number: number;
                    replacement_sale_id: string;
                    was_replayed: boolean;
                })[];
            };
            list_pos_access_history_back_office_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                    target_before_at?: string | null;
                    target_before_id?: string | null;
                    target_limit?: number | null;
                };
                Returns: Json;
            };
            list_pos_access_history_back_office_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                    target_operator_kind?: string | null;
                    target_before_at?: string | null;
                    target_before_id?: string | null;
                    target_limit?: number | null;
                };
                Returns: Json;
            };
            list_pos_employee_pin_readiness_back_office_v1: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            list_pos_operational_alerts: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: ({
                    acknowledged_at: string;
                    alert_id: string;
                    alert_type: string;
                    assigned_employee_name: string;
                    device_id: string;
                    diagnostic: Json;
                    escalation_channel: string;
                    first_detected_at: string;
                    last_detected_at: string;
                    occurrence_count: number;
                    register_id: string;
                    runbook_key: string;
                    severity: string;
                    status: string;
                    store_id: string;
                })[];
            };
            list_pos_station_operators_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_search?: string | null;
                };
                Returns: Json;
            };
            list_pos_station_sessions_back_office_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                    target_limit?: number | null;
                };
                Returns: Json;
            };
            list_security_audit_history_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id?: string | null;
                    target_operator_kind?: string | null;
                    target_limit?: number | null;
                };
                Returns: Json;
            };
            manage_organization_lifecycle: {
                Args: {
                    target_organization_id: string | null;
                    target_action: string | null;
                    target_reason?: string | null;
                };
                Returns: Json;
            };
            merge_open_tickets: {
                Args: {
                    target_organization_id: string | null;
                    target_source_ticket_id: string | null;
                    target_destination_ticket_id: string | null;
                };
                Returns: undefined;
            };
            move_open_ticket_lines: {
                Args: {
                    target_organization_id: string | null;
                    target_source_ticket_id: string | null;
                    target_destination_ticket_id: string | null;
                    target_lines: Json | null;
                };
                Returns: undefined;
            };
            open_pos_station_shift_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_opening_cash_minor: number | null;
                    target_opening_note: string | null;
                };
                Returns: Json;
            };
            open_register_shift: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_opening_cash_minor: number | null;
                    target_opening_note: string | null;
                };
                Returns: ({
                    opened_at: string;
                    shift_id: string;
                    was_replayed: boolean;
                })[];
            };
            owner_access_v1: {
                Args: {
                    target_organization_id: string | null;
                    input: Json | null;
                };
                Returns: Json;
            };
            post_inventory_count: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_id: string | null;
                    target_operation_id: string | null;
                };
                Returns: undefined;
            };
            prepare_organization_export: {
                Args: {
                    target_organization_id: string | null;
                };
                Returns: Json;
            };
            prepare_pos_station_offline_manifest_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_manifest_id: string | null;
                    target_verifier_id: string | null;
                };
                Returns: Json;
            };
            produce_composite: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                    target_quantity: number | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            provision_customer_display_session: {
                Args: {
                    target_organization_id: string | null;
                    target_register_id: string | null;
                    target_access_token_hash: string | null;
                    target_realtime_topic: string | null;
                };
                Returns: ({
                    session_id: string;
                })[];
            };
            queue_receipt_delivery: {
                Args: {
                    target_organization_id: string | null;
                    target_receipt_id: string | null;
                    target_delivery_channel: string | null;
                    target_recipient: string | null;
                    target_idempotency_key: string | null;
                };
                Returns: ({
                    delivery_request_id: string;
                    delivery_status: string;
                    was_replayed: boolean;
                })[];
            };
            quote_refund_sale_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_sale_id: string | null;
                    target_items: Json | null;
                };
                Returns: Json;
            };
            receive_inventory_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_transfer_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            receive_purchase_order: {
                Args: {
                    target_organization_id: string | null;
                    target_purchase_order_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            receive_stock_request: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_request_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            receive_stock_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_transfer_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            reconcile_pos_station_cash_checkout_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_original_session_id: string | null;
                    target_idempotency_key: string | null;
                    target_reason: string | null;
                    target_manager_employee_number: string | null;
                    target_manager_pin: string | null;
                };
                Returns: Json;
            };
            record_cash_movement: {
                Args: {
                    target_organization_id: string | null;
                    target_shift_id: string | null;
                    target_movement_type: string | null;
                    target_amount_minor: number | null;
                    target_reason: string | null;
                    target_idempotency_key: string | null;
                    target_approval_request_id?: string | null;
                };
                Returns: ({
                    cash_movement_id: string;
                    created_at: string;
                    was_replayed: boolean;
                })[];
            };
            record_inventory_adjustment_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                    target_variant_id: string | null;
                    target_quantity_delta: number | null;
                    target_reason_code: string | null;
                    target_note: string | null;
                };
                Returns: string;
            };
            record_inventory_adjustment_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                    target_quantity_delta: number | null;
                    target_reason_code: string | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                    target_approval_request_id?: string | null;
                    target_variant_id?: string | null;
                };
                Returns: string;
            };
            record_offline_sync_event: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_shift_id: string | null;
                    target_device_id: string | null;
                    target_idempotency_key: string | null;
                    target_local_receipt_reference: string | null;
                    target_local_created_at: string | null;
                    target_state: string | null;
                    target_conflict_type: string | null;
                    target_failure_message: string | null;
                    target_official_receipt_number?: number | null;
                };
                Returns: string;
            };
            record_organization_recovery_drill: {
                Args: {
                    target_organization_id: string | null;
                    target_drill_type: string | null;
                    target_outcome: string | null;
                    target_recovery_point_at: string | null;
                    target_duration_minutes: number | null;
                    target_notes: string | null;
                };
                Returns: Json;
            };
            record_pos_station_cash_pay_in_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_shift_id: string | null;
                    target_amount_minor: number | null;
                    target_reason: string | null;
                    target_idempotency_key: string | null;
                };
                Returns: Json;
            };
            refund_sale: {
                Args: {
                    target_organization_id: string | null;
                    target_sale_id: string | null;
                    target_payment_method_id: string | null;
                    target_idempotency_key: string | null;
                    target_reason: string | null;
                    target_reference_number: string | null;
                    target_items: Json | null;
                    target_approval_request_id?: string | null;
                };
                Returns: ({
                    refund_id: string;
                    refund_number: number;
                    total_minor: number;
                    was_replayed: boolean;
                })[];
            };
            register_pos_device: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_device_id: string | null;
                    target_name: string | null;
                    target_app_version: string | null;
                    target_secret: string | null;
                };
                Returns: ({
                    device_id: string;
                    last_seen_at: string;
                    register_id: string;
                    status: string;
                    store_id: string;
                })[];
            };
            remove_inventory_policy_override: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                };
                Returns: undefined;
            };
            replay_pos_station_offline_cash_sale_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_event_id: string | null;
                    target_device_sequence: number | null;
                    target_local_receipt_reference: string | null;
                    target_local_created_at: string | null;
                    target_shift_id: string | null;
                    target_manifest_id: string | null;
                    target_verifier_id: string | null;
                    target_employee_id: string | null;
                    target_policy_version: number | null;
                    target_permission_version: number | null;
                    target_revocation_checkpoint: number | null;
                    target_trusted_time_sec: number | null;
                    target_trusted_sequence: number | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_cash_method_id: string | null;
                    target_tendered_minor: number | null;
                };
                Returns: Json;
            };
            replay_pos_station_offline_cash_sale_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_event_id: string | null;
                    target_device_sequence: number | null;
                    target_local_receipt_reference: string | null;
                    target_local_created_at: string | null;
                    target_shift_id: string | null;
                    target_manifest_id: string | null;
                    target_verifier_id: string | null;
                    target_employee_id: string | null;
                    target_policy_version: number | null;
                    target_permission_version: number | null;
                    target_revocation_checkpoint: number | null;
                    target_trusted_time_sec: number | null;
                    target_trusted_sequence: number | null;
                    target_idempotency_key: string | null;
                    target_items: Json | null;
                    target_cash_method_id: string | null;
                    target_tendered_minor: number | null;
                    target_expected_total_minor: number | null;
                    target_currency_code: string | null;
                };
                Returns: Json;
            };
            replay_pos_station_outage_sale_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_event: Json | null;
                };
                Returns: Json;
            };
            report_pos_device_sync_telemetry: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_employee_id: string | null;
                    target_employee_name: string | null;
                    target_connection_mode: string | null;
                    target_app_version: string | null;
                    target_last_successful_sync_at: string | null;
                    target_device_checkpoint: number | null;
                    target_server_checkpoint: number | null;
                    target_queue_depth: number | null;
                    target_conflict_count: number | null;
                    target_failed_count: number | null;
                    target_offline_since: string | null;
                    target_crash_count?: number | null;
                    target_crash_window_started_at?: string | null;
                    target_last_crash_at?: string | null;
                    target_anr_count?: number | null;
                    target_last_anr_at?: string | null;
                    target_api_average_latency_ms?: number | null;
                    target_api_max_latency_ms?: number | null;
                    target_api_failure_count?: number | null;
                    target_sync_average_latency_ms?: number | null;
                    target_sync_max_latency_ms?: number | null;
                    target_local_database_health?: string | null;
                    target_local_schema_version?: number | null;
                };
                Returns: ({
                    device_id: string;
                    heartbeat_at: string;
                })[];
            };
            request_manager_approval: {
                Args: {
                    target_organization_id: string | null;
                    target_operation_code: string | null;
                    target_reason: string | null;
                    target_payload: Json | null;
                };
                Returns: ({
                    approval_request_id: string;
                    decision: string;
                    expires_at: string;
                    message: string;
                })[];
            };
            reserve_pos_device_sequence: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_device_sequence: number | null;
                    target_idempotency_key: string | null;
                    target_local_receipt_reference: string | null;
                };
                Returns: ({
                    expected_sequence: number;
                    server_checkpoint: number;
                    status: string;
                })[];
            };
            restore_tindio_payment_preset: {
                Args: {
                    target_organization_id: string | null;
                    target_preset_code: string | null;
                    target_store_ids: (string)[] | null;
                };
                Returns: string;
            };
            retire_pos_device: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_custody_decision: string | null;
                    target_reason: string | null;
                    target_loss_confirmation?: string | null;
                };
                Returns: ({
                    custody_decision: string;
                    device_id: string;
                    lost_custody_count: number;
                    revoked_at: string;
                    status: string;
                })[];
            };
            return_to_supplier: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_supplier_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            revalidate_pos_station_offline_manifest_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_manifest_id: string | null;
                    target_verifier_id: string | null;
                };
                Returns: Json;
            };
            revoke_loyalty_card: {
                Args: {
                    target_organization_id: string | null;
                    target_loyalty_card_id: string | null;
                    target_reason: string | null;
                };
                Returns: undefined;
            };
            revoke_pos_device: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_reason?: string | null;
                };
                Returns: ({
                    device_id: string;
                    revoked_at: string;
                    status: string;
                })[];
            };
            revoke_pos_shared_pin_back_office_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_expected_version: number | null;
                };
                Returns: Json;
            };
            revoke_pos_station_session_back_office_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_session_id: string | null;
                };
                Returns: Json;
            };
            rotate_loyalty_card_qr: {
                Args: {
                    target_organization_id: string | null;
                    target_loyalty_card_id: string | null;
                    target_verification_token: string | null;
                    target_reason: string | null;
                };
                Returns: ({
                    card_code: string;
                    card_id: string;
                })[];
            };
            rotate_pos_shared_pin_back_office_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_pin: string | null;
                    target_expected_version: number | null;
                };
                Returns: Json;
            };
            save_inventory_count_line_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_id: string | null;
                    target_product_id: string | null;
                    target_counted_quantity: number | null;
                    target_variant_id?: string | null;
                };
                Returns: undefined;
            };
            save_open_ticket: {
                Args: never;
                Returns: ({
                    created_at: string;
                    ticket_id: string;
                    updated_at: string;
                })[];
            };
            save_open_ticket_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_ticket_id: string | null;
                    target_customer_id: string | null;
                    target_dining_option_id: string | null;
                    target_assigned_employee_id: string | null;
                    target_label: string | null;
                    target_note: string | null;
                    target_cart: Json | null;
                };
                Returns: ({
                    created_at: string;
                    ticket_id: string;
                    updated_at: string;
                })[];
            };
            save_pos_individual_access_policy_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_pin_min_length: number | null;
                    target_auto_lock_seconds: number | null;
                    target_lock_on_background: boolean | null;
                    target_lock_after_checkout: boolean | null;
                    target_expected_version?: number | null;
                };
                Returns: Json;
            };
            save_pos_individual_access_policy_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_pin_min_length: number | null;
                    target_auto_lock_seconds: number | null;
                    target_lock_on_background: boolean | null;
                    target_lock_after_checkout: boolean | null;
                    target_expected_version: number | null;
                    target_pin_required: boolean | null;
                };
                Returns: Json;
            };
            save_pos_outage_settings_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_policy_id: string | null;
                    target_policy_version: number | null;
                    target_expected_config_version: number | null;
                    target_change: Json | null;
                };
                Returns: Json;
            };
            save_pos_owner_access_policy_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_pin_min_length: number | null;
                    target_auto_lock_seconds: number | null;
                    target_lock_on_background: boolean | null;
                    target_lock_after_checkout: boolean | null;
                    target_owner_quick_access_enabled: boolean | null;
                    target_expected_version?: number | null;
                };
                Returns: Json;
            };
            save_pos_shared_access_policy_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_pin_min_length: number | null;
                    target_auto_lock_seconds: number | null;
                    target_lock_on_background: boolean | null;
                    target_lock_after_checkout: boolean | null;
                    target_allow_shared_drawer_sales: boolean | null;
                    target_expected_version?: number | null;
                };
                Returns: Json;
            };
            save_pos_shared_profile_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_permission_codes: (string)[] | null;
                    target_expected_version?: number | null;
                };
                Returns: Json;
            };
            save_smart_menu_configuration: {
                Args: {
                    target_store_id: string | null;
                    target_is_enabled: boolean | null;
                    target_show_prices: boolean | null;
                    target_show_images: boolean | null;
                    target_show_unavailable: boolean | null;
                    target_show_variants: boolean | null;
                    target_show_modifiers: boolean | null;
                    target_category_ids: (string)[] | null;
                    target_product_ids: (string)[] | null;
                };
                Returns: string;
            };
            search_pos_catalog: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_query?: string | null;
                    target_category_id?: string | null;
                    target_offset?: number | null;
                    target_limit?: number | null;
                };
                Returns: ({
                    allow_fractional_quantity: boolean;
                    barcode: string;
                    category_id: string;
                    image_url: string;
                    is_variable_price: boolean;
                    price_minor: number;
                    product_id: string;
                    product_name: string;
                    sku: string;
                    unit: string;
                    variant_id: string;
                    variant_name: string;
                })[];
            };
            search_pos_customers: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_query: string | null;
                    target_limit: number | null;
                };
                Returns: ({
                    customer_id: string;
                    customer_number: number;
                    email: string;
                    full_name: string;
                    loyalty_card_code: string;
                    loyalty_points: number;
                    phone: string;
                })[];
            };
            set_catalog_product_archived_safely: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_is_archived: boolean | null;
                };
                Returns: string;
            };
            set_catalog_product_store_availability: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_store_ids: (string)[] | null;
                };
                Returns: number;
            };
            set_catalog_product_store_configuration_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_store_id: string | null;
                    target_price_override_minor: number | null;
                    target_restock_policy: string | null;
                };
                Returns: undefined;
            };
            set_customer_display_state: {
                Args: {
                    target_organization_id: string | null;
                    target_session_id: string | null;
                    target_state: Json | null;
                };
                Returns: undefined;
            };
            set_employee_pin: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_pin: string | null;
                };
                Returns: undefined;
            };
            set_employee_pos_pin_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_pin: string | null;
                };
                Returns: Json;
            };
            set_kitchen_order_priority: {
                Args: {
                    target_organization_id: string | null;
                    target_kitchen_order_id: string | null;
                    target_priority: string | null;
                };
                Returns: ({
                    priority: string;
                })[];
            };
            set_kitchen_station_category_route: {
                Args: {
                    target_organization_id: string | null;
                    target_category_id: string | null;
                    target_station: string | null;
                };
                Returns: ({
                    category_id: string;
                    station: string;
                })[];
            };
            set_payment_method_offline_policy: {
                Args: {
                    target_organization_id: string | null;
                    target_payment_method_id: string | null;
                    target_offline_policy: string | null;
                };
                Returns: boolean;
            };
            set_pos_favorite_tile: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                    target_variant_id: string | null;
                    target_is_favorite: boolean | null;
                };
                Returns: boolean;
            };
            set_pos_shared_mode_control_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_allowed: boolean | null;
                    target_expected_version: number | null;
                };
                Returns: Json;
            };
            set_store_payment_method_configuration: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_payment_method_id: string | null;
                    target_is_enabled: boolean | null;
                };
                Returns: boolean;
            };
            ship_stock_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_source_store_id: string | null;
                    target_destination_store_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                };
                Returns: string;
            };
            split_open_ticket: {
                Args: {
                    target_organization_id: string | null;
                    target_source_ticket_id: string | null;
                    target_label: string | null;
                    target_lines: Json | null;
                };
                Returns: string;
            };
            start_stock_request_picking: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_request_id: string | null;
                };
                Returns: undefined;
            };
            station_discount_approval_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_payload: Json | null;
                };
                Returns: Json;
            };
            station_operations_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_payload: Json | null;
                };
                Returns: Json;
            };
            station_workspace_support_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_payload: Json | null;
                };
                Returns: Json;
            };
            station_workspace_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                    target_payload: Json | null;
                };
                Returns: Json;
            };
            submit_inventory_count_for_review: {
                Args: {
                    target_organization_id: string | null;
                    target_inventory_count_id: string | null;
                };
                Returns: undefined;
            };
            submit_inventory_transfer: {
                Args: {
                    target_organization_id: string | null;
                    target_stock_transfer_id: string | null;
                    target_note: string | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            transfer_stock: {
                Args: {
                    target_organization_id: string | null;
                    target_source_store_id: string | null;
                    target_destination_store_id: string | null;
                    target_lines: Json | null;
                    target_note: string | null;
                };
                Returns: string;
            };
            unlock_pos_station_employee_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_employee_id: string | null;
                    target_pin: string | null;
                };
                Returns: Json;
            };
            unlock_pos_station_pin_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_pin: string | null;
                };
                Returns: Json;
            };
            unlock_pos_station_shared_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_pin: string | null;
                };
                Returns: Json;
            };
            update_approval_rule: {
                Args: {
                    target_organization_id: string | null;
                    target_operation_code: string | null;
                    target_decision: string | null;
                    target_amount_threshold_minor: number | null;
                    target_is_enabled: boolean | null;
                };
                Returns: undefined;
            };
            update_business_profile_features: {
                Args: {
                    target_organization_id: string | null;
                    target_business_type: string | null;
                    target_feature_settings: Json | null;
                };
                Returns: Json;
            };
            update_catalog_product_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_name: string | null;
                    target_description: string | null;
                    target_category_id: string | null;
                    target_sku: string | null;
                    target_barcode: string | null;
                    target_price_minor: number | null;
                    target_cost_minor: number | null;
                    target_track_inventory: boolean | null;
                    target_unit: string | null;
                    target_image_url: string | null;
                    target_is_variable_price: boolean | null;
                    target_allow_fractional_quantity: boolean | null;
                };
                Returns: string;
            };
            update_catalog_product_v3: {
                Args: {
                    target_organization_id: string | null;
                    target_product_id: string | null;
                    target_name: string | null;
                    target_description: string | null;
                    target_category_id: string | null;
                    target_sku: string | null;
                    target_barcode: string | null;
                    target_price_minor: number | null;
                    target_cost_minor: number | null;
                    target_track_inventory: boolean | null;
                    target_unit: string | null;
                    target_image_url: string | null;
                    target_is_variable_price: boolean | null;
                    target_allow_fractional_quantity: boolean | null;
                    target_composite_inventory_mode: string | null;
                };
                Returns: string;
            };
            update_custom_role: {
                Args: {
                    target_organization_id: string | null;
                    target_role_id: string | null;
                    role_name: string | null;
                    role_description: string | null;
                    permission_codes: (string)[] | null;
                };
                Returns: string;
            };
            update_customer_profile: {
                Args: {
                    target_organization_id: string | null;
                    target_customer_id: string | null;
                    target_full_name: string | null;
                    target_email: string | null;
                    target_phone: string | null;
                    target_address: string | null;
                    target_birthday: string | null;
                    target_notes: string | null;
                    target_loyalty_card_code: string | null;
                    target_segment_ids?: (string)[] | null;
                };
                Returns: undefined;
            };
            update_employee_assignments: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_job_title: string | null;
                    target_status: string | null;
                    target_role_ids: (string)[] | null;
                    target_store_ids: (string)[] | null;
                };
                Returns: string;
            };
            update_employee_profile: {
                Args: {
                    target_organization_id: string | null;
                    target_employee_id: string | null;
                    target_full_name: string | null;
                    target_phone: string | null;
                };
                Returns: undefined;
            };
            update_inventory_policy: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_negative_stock_policy: string | null;
                };
                Returns: undefined;
            };
            update_kitchen_order_item_status: {
                Args: {
                    target_organization_id: string | null;
                    target_kitchen_order_item_id: string | null;
                    target_status: string | null;
                };
                Returns: ({
                    item_status: string;
                    order_status: string;
                })[];
            };
            update_kitchen_order_status: {
                Args: {
                    target_organization_id: string | null;
                    target_kitchen_order_id: string | null;
                    target_status: string | null;
                };
                Returns: ({
                    status: string;
                })[];
            };
            update_organization_inventory_policy: {
                Args: {
                    target_organization_id: string | null;
                    target_negative_stock_policy: string | null;
                };
                Returns: undefined;
            };
            update_payment_method_configuration: {
                Args: {
                    target_organization_id: string | null;
                    target_payment_method_id: string | null;
                    target_name: string | null;
                    target_is_enabled: boolean | null;
                    target_requires_reference: boolean | null;
                    target_sort_order: number | null;
                };
                Returns: boolean;
            };
            update_product_unit: {
                Args: {
                    target_organization_id: string | null;
                    target_unit_id: string | null;
                    target_unit_code: string | null;
                    target_unit_name: string | null;
                    target_factor_to_base: number | null;
                    target_is_sale_unit: boolean | null;
                    target_is_purchase_unit: boolean | null;
                    target_operation_id: string | null;
                };
                Returns: string;
            };
            update_receipt_delivery_status: {
                Args: {
                    target_delivery_request_id: string | null;
                    target_status: string | null;
                    target_provider_message_id?: string | null;
                    target_failure_reason?: string | null;
                };
                Returns: boolean;
            };
            update_receipt_settings: {
                Args: {
                    target_organization_id: string | null;
                    target_business_name: string | null;
                    target_business_address: string | null;
                    target_business_phone: string | null;
                    target_business_email: string | null;
                    target_business_tax_id: string | null;
                    target_business_website: string | null;
                    target_header_message: string | null;
                    target_footer_message: string | null;
                    target_paper_width_mm: number | null;
                    target_show_store_address: boolean | null;
                    target_show_store_phone: boolean | null;
                    target_show_cashier: boolean | null;
                    target_show_register: boolean | null;
                    target_show_payment_details: boolean | null;
                };
                Returns: boolean;
            };
            update_shift_cash_close_setting: {
                Args: {
                    target_organization_id: string | null;
                    target_show_expected_cash_before_close: boolean | null;
                };
                Returns: boolean;
            };
            update_supplier: {
                Args: {
                    target_organization_id: string | null;
                    target_supplier_id: string | null;
                    target_name: string | null;
                    target_contact_name: string | null;
                    target_email: string | null;
                    target_phone: string | null;
                    target_address: string | null;
                    target_notes: string | null;
                    target_is_active: boolean | null;
                };
                Returns: string;
            };
            update_supplier_lead_time: {
                Args: {
                    target_organization_id: string | null;
                    target_supplier_id: string | null;
                    target_lead_time_days: number | null;
                };
                Returns: undefined;
            };
            upsert_inventory_replenishment_rule_v2: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_product_id: string | null;
                    target_reorder_point: number | null;
                    target_target_stock: number | null;
                    target_variant_id?: string | null;
                    target_preferred_warehouse_id?: string | null;
                };
                Returns: string;
            };
            validate_pos_cart_stock: {
                Args: {
                    target_organization_id: string | null;
                    target_store_id: string | null;
                    target_register_id: string | null;
                    target_items: Json | null;
                };
                Returns: Json;
            };
            validate_pos_device: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                };
                Returns: ({
                    app_version: string;
                    device_id: string;
                    device_name: string;
                    last_seen_at: string;
                    register_id: string;
                    store_id: string;
                })[];
            };
            validate_pos_operator_session_v1: {
                Args: {
                    target_organization_id: string | null;
                    target_device_id: string | null;
                    target_secret: string | null;
                    target_app_version: string | null;
                    target_session_id: string | null;
                };
                Returns: Json;
            };
            verify_loyalty_card_qr: {
                Args: {
                    target_loyalty_card_id: string | null;
                    target_verification_token: string | null;
                };
                Returns: ({
                    card_code: string;
                    expires_at: string;
                    stamp_count: number;
                    stamp_target: number;
                    verification_status: string;
                })[];
            };
        };
        Enums: {
            [_ in never]: never;
        };
        CompositeTypes: {
            [_ in never]: never;
        };
    };
};
type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;
type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];
export type Tables<DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"]) : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
    Row: infer R;
} ? R : never : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
    Row: infer R;
} ? R : never : never;
export type TablesInsert<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Insert: infer I;
} ? I : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Insert: infer I;
} ? I : never : never;
export type TablesUpdate<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Update: infer U;
} ? U : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Update: infer U;
} ? U : never : never;
export type Enums<DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | {
    schema: keyof DatabaseWithoutInternals;
}, EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"] : never = never> = DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName] : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions] : never;
export type CompositeTypes<PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] | {
    schema: keyof DatabaseWithoutInternals;
}, CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"] : never = never> = PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName] : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions] : never;
export const Constants = {
    "public": {
        "Enums": {}
    }
} as const;
export type TableRow<TableName extends keyof DefaultSchema["Tables"]> = Tables<TableName>;
