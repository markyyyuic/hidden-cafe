export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      branch_settings: {
        Row: {
          branch_id: string
          currency_code: string
          language: string
          receipt_footer: string
          receipt_header: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          currency_code?: string
          language?: string
          receipt_footer?: string
          receipt_header?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          currency_code?: string
          language?: string
          receipt_footer?: string
          receipt_header?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_settings_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string
          contact_number: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          contact_number?: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          address?: string
          contact_number?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      developer_account: {
        Row: {
          created_at: string
          singleton: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          singleton?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          singleton?: boolean
          user_id?: string
        }
        Relationships: []
      }
      employee_module_permissions: {
        Row: {
          created_at: string
          enabled: boolean
          module_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          module_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          module_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_module_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      employee_profiles: {
        Row: {
          branch_id: string
          created_at: string
          email: string
          full_name: string
          role: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          email: string
          full_name: string
          role: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          email?: string
          full_name?: string
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          branch_id: string
          category: string
          created_at: string
          creation_payload_hash: string
          current_quantity: number
          id: string
          minimum_quantity: number
          name: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          category: string
          created_at?: string
          creation_payload_hash: string
          current_quantity?: number
          id: string
          minimum_quantity?: number
          name: string
          unit: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          category?: string
          created_at?: string
          creation_payload_hash?: string
          current_quantity?: number
          id?: string
          minimum_quantity?: number
          name?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          branch_id: string
          created_at: string
          employee_id: string | null
          employee_name_snapshot: string
          id: string
          idempotency_key: string | null
          inventory_item_id: string
          new_quantity: number
          payload_hash: string | null
          previous_quantity: number
          quantity_delta: number
          reason: string
          remarks: string
          type: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          employee_id?: string | null
          employee_name_snapshot: string
          id?: string
          idempotency_key?: string | null
          inventory_item_id: string
          new_quantity: number
          payload_hash?: string | null
          previous_quantity: number
          quantity_delta: number
          reason: string
          remarks?: string
          type: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          employee_id?: string | null
          employee_name_snapshot?: string
          id?: string
          idempotency_key?: string | null
          inventory_item_id?: string
          new_quantity?: number
          payload_hash?: string | null
          previous_quantity?: number
          quantity_delta?: number
          reason?: string
          remarks?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "inventory_movements_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "v_inventory_status"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          category_snapshot: string
          id: string
          line_total_minor_units: number | null
          order_id: string
          price_version_id: string | null
          product_description_snapshot: string
          product_id: string | null
          product_name_snapshot: string
          quantity: number
          selected_options_snapshot: NonNullable<Json>
          unit_price_minor_units: number
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          category_snapshot: string
          id?: string
          line_total_minor_units?: never
          order_id: string
          price_version_id?: string | null
          product_description_snapshot?: string
          product_id?: string | null
          product_name_snapshot: string
          quantity: number
          selected_options_snapshot?: NonNullable<Json>
          unit_price_minor_units: number
          variant_id?: string | null
        }
        Update: {
          category_snapshot?: string
          id?: string
          line_total_minor_units?: never
          order_id?: string
          price_version_id?: string | null
          product_description_snapshot?: string
          product_id?: string | null
          product_name_snapshot?: string
          quantity?: number
          selected_options_snapshot?: NonNullable<Json>
          unit_price_minor_units?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_transaction_history"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_price_version_id_fkey"
            columns: ["price_version_id"]
            isOneToOne: false
            referencedRelation: "product_variant_prices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          branch_id: string
          cashier_id: string | null
          cashier_name_snapshot: string
          client_created_at: string
          completed_at: string
          device_id: string
          id: string
          order_number_seq: number | null
          order_type: string
          received_at: string
          status: string
          sync_payload_hash: string
          total_minor_units: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          cashier_id?: string | null
          cashier_name_snapshot: string
          client_created_at: string
          completed_at?: string
          device_id: string
          id: string
          order_number_seq?: number | null
          order_type: string
          received_at?: string
          status?: string
          sync_payload_hash: string
          total_minor_units: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          branch_id?: string
          cashier_id?: string | null
          cashier_name_snapshot?: string
          client_created_at?: string
          completed_at?: string
          device_id?: string
          id?: string
          order_number_seq?: number | null
          order_type?: string
          received_at?: string
          status?: string
          sync_payload_hash?: string
          total_minor_units?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_tendered_minor_units: number
          change_minor_units: number
          id: string
          method: string
          order_id: string
          paid_at: string
          processed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_tendered_minor_units: number
          change_minor_units: number
          id?: string
          method?: string
          order_id: string
          paid_at?: string
          processed_by?: string | null
          status?: string
        }
        Update: {
          amount_tendered_minor_units?: number
          change_minor_units?: number
          id?: string
          method?: string
          order_id?: string
          paid_at?: string
          processed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "v_transaction_history"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payments_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      product_option_groups: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          is_required: boolean
          name: string
          position: number
          product_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          name: string
          position?: number
          product_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          name?: string
          position?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_option_groups_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_option_values: {
        Row: {
          created_at: string
          group_id: string
          id: string
          is_active: boolean
          position: number
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          is_active?: boolean
          position?: number
          value: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          is_active?: boolean
          position?: number
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_option_values_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "product_option_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variant_options: {
        Row: {
          option_group_id: string
          option_value_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          option_group_id: string
          option_value_id: string
          variant_id: string
        }
        Update: {
          option_group_id?: string
          option_value_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variant_options_option_group_id_fkey"
            columns: ["option_group_id"]
            isOneToOne: false
            referencedRelation: "product_option_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variant_options_option_group_id_option_value_id_fkey"
            columns: ["option_group_id", "option_value_id"]
            isOneToOne: false
            referencedRelation: "product_option_values"
            referencedColumns: ["group_id", "id"]
          },
          {
            foreignKeyName: "product_variant_options_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variant_prices: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          price_minor_units: number
          valid_from: string
          valid_until: string | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          price_minor_units: number
          valid_from?: string
          valid_until?: string | null
          variant_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          price_minor_units?: number
          valid_from?: string
          valid_until?: string | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variant_prices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "product_variant_prices_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          option_signature: NonNullable<Json>
          product_id: string
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          option_signature?: NonNullable<Json>
          product_id: string
          sku?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          option_signature?: NonNullable<Json>
          product_id?: string
          sku?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          branch_id: string
          category: string
          created_at: string
          description: string
          id: string
          image_fit: string
          image_storage_path: string | null
          is_available: boolean
          name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          category: string
          created_at?: string
          description?: string
          id?: string
          image_fit?: string
          image_storage_path?: string | null
          is_available?: boolean
          name: string
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          category?: string
          created_at?: string
          description?: string
          id?: string
          image_fit?: string
          image_storage_path?: string | null
          is_available?: boolean
          name?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_items: {
        Row: {
          amount_minor_units: number
          order_item_id: string
          quantity: number
          refund_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor_units: number
          order_item_id: string
          quantity: number
          refund_id: string
        }
        Update: {
          amount_minor_units?: number
          order_item_id?: string
          quantity?: number
          refund_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "refund_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_items_refund_id_fkey"
            columns: ["refund_id"]
            isOneToOne: false
            referencedRelation: "refunds"
            referencedColumns: ["id"]
          },
        ]
      }
      refunds: {
        Row: {
          amount_minor_units: number
          created_at: string
          external_transfer_confirmed_at: string | null
          external_transfer_confirmed_by: string | null
          id: string
          method: string
          order_id: string
          payload_hash: string
          payment_id: string
          processed_by: string | null
          remarks: string
          reason: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_minor_units: number
          created_at?: string
          external_transfer_confirmed_at?: string | null
          external_transfer_confirmed_by?: string | null
          id: string
          method?: string
          order_id: string
          payload_hash: string
          payment_id: string
          processed_by?: string | null
          remarks?: string
          reason: string
          status?: string
        }
        Update: {
          amount_minor_units?: number
          created_at?: string
          external_transfer_confirmed_at?: string | null
          external_transfer_confirmed_by?: string | null
          id?: string
          method?: string
          order_id?: string
          payload_hash?: string
          payment_id?: string
          processed_by?: string | null
          remarks?: string
          reason?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_transaction_history"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "refunds_external_transfer_confirmed_by_fkey"
            columns: ["external_transfer_confirmed_by"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount_minor_units: number
          branch_id: string
          created_at: string
          direction: string
          id: string
          movement_type: string
          order_id: string
          payment_id: string | null
          processed_by: string | null
          refund_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_minor_units: number
          branch_id: string
          created_at?: string
          direction: string
          id?: string
          movement_type: string
          order_id: string
          payment_id?: string | null
          processed_by?: string | null
          refund_id?: string | null
        }
        Update: {
          amount_minor_units?: number
          branch_id?: string
          created_at?: string
          direction?: string
          id?: string
          movement_type?: string
          order_id?: string
          payment_id?: string | null
          processed_by?: string | null
          refund_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "cash_movements_refund_id_fkey"
            columns: ["refund_id"]
            isOneToOne: true
            referencedRelation: "refunds"
            referencedColumns: ["id"]
          },
        ]
      }
      system_logs: {
        Row: {
          action: string
          actor_name_snapshot: string
          actor_user_id: string | null
          description: string
          details: NonNullable<Json>
          id: string
          module: string
          occurred_at: string
          resource_id: string | null
          resource_type: string
          severity: string
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_name_snapshot: string
          actor_user_id?: string | null
          description: string
          details?: NonNullable<Json>
          id?: string
          module: string
          occurred_at?: string
          resource_id?: string | null
          resource_type: string
          severity: string
          status: string
        }
        Update: {
          action?: string
          actor_name_snapshot?: string
          actor_user_id?: string | null
          description?: string
          details?: NonNullable<Json>
          id?: string
          module?: string
          occurred_at?: string
          resource_id?: string | null
          resource_type?: string
          severity?: string
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_category_performance: {
        Row: {
          branch_id: string | null
          category_snapshot: string | null
          gross_sales_minor_units: number | null
          units_sold: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_daily_sales: {
        Row: {
          branch_id: string | null
          business_date: string | null
          completed_transactions: number | null
          gross_sales_minor_units: number | null
          net_sales_minor_units: number | null
          refunds_minor_units: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_daily_cash_movements: {
        Row: {
          branch_id: string | null
          business_date: string | null
          cash_in_minor_units: number | null
          cash_out_minor_units: number | null
          net_cash_movement_minor_units: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "cash_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_daily_refunds_by_method: {
        Row: {
          branch_id: string | null
          business_date: string | null
          method: string | null
          refund_count: number | null
          refunded_minor_units: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_inventory_status: {
        Row: {
          branch_id: string | null
          category: string | null
          current_quantity: number | null
          id: string | null
          minimum_quantity: number | null
          name: string | null
          stock_status: string | null
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          category?: string | null
          current_quantity?: number | null
          id?: string | null
          minimum_quantity?: number | null
          name?: string | null
          stock_status?: never
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          branch_id?: string | null
          category?: string | null
          current_quantity?: number | null
          id?: string | null
          minimum_quantity?: number | null
          name?: string | null
          stock_status?: never
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_product_performance: {
        Row: {
          branch_id: string | null
          category_snapshot: string | null
          gross_sales_minor_units: number | null
          product_id: string | null
          product_name_snapshot: string | null
          units_sold: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_transaction_history: {
        Row: {
          amount_tendered_minor_units: number | null
          branch_id: string | null
          cashier_id: string | null
          cashier_name_snapshot: string | null
          change_minor_units: number | null
          client_created_at: string | null
          completed_at: string | null
          device_id: string | null
          net_sales_minor_units: number | null
          order_id: string | null
          order_number: string | null
          order_number_seq: number | null
          order_type: string | null
          received_at: string | null
          refunded_minor_units: number | null
          status: string | null
          total_minor_units: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "employee_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
    }
    Functions: {
      adjust_inventory_stock: {
        Args: {
          p_inventory_item_id: string
          p_movement_id: string
          p_quantity: number
          p_reason: string
          p_remarks?: string
          p_type: string
        }
        Returns: string
      }
      adjust_inventory_stock_core: {
        Args: {
          p_inventory_item_id: string
          p_movement_id: string
          p_quantity: number
          p_reason: string
          p_remarks?: string
          p_type: string
        }
        Returns: string
      }
      claim_developer_account: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      create_inventory_item: {
        Args: {
          p_category: string
          p_item_id: string
          p_minimum_quantity: number
          p_name: string
          p_opening_quantity: number
          p_unit: string
        }
        Returns: string
      }
      create_inventory_item_core: {
        Args: {
          p_category: string
          p_item_id: string
          p_minimum_quantity: number
          p_name: string
          p_opening_quantity: number
          p_unit: string
        }
        Returns: string
      }
      current_employee_branch_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_employee_role: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      developer_create_employee_profile: {
        Args: {
          p_branch_id: string
          p_full_name: string
          p_module_keys?: Json
          p_role: string
          p_user_id: string
        }
        Returns: string
      }
      developer_update_employee_profile: {
        Args: {
          p_full_name: string
          p_module_keys?: Json
          p_role: string
          p_user_id: string
        }
        Returns: string
      }
      has_employee_module_access: {
        Args: { p_module_key: string }
        Returns: boolean
      }
      is_branch_manager: { Args: { p_branch_id: string }; Returns: boolean }
      is_developer: { Args: Record<PropertyKey, never>; Returns: boolean }
      record_refund: {
        Args:
          | {
              p_amount_minor_units: number
              p_items?: Json
              p_order_id: string
              p_reason: string
              p_refund_id: string
            }
          | {
              p_amount_minor_units: number
              p_external_transfer_completed: boolean
              p_items: Json
              p_method: string
              p_order_id: string
              p_remarks: string
              p_reason: string
              p_refund_id: string
            }
        Returns: string
      }
      record_refund_core: {
        Args: {
          p_amount_minor_units: number
          p_external_transfer_completed: boolean
          p_items: Json
          p_method: string
          p_order_id: string
          p_remarks: string
          p_reason: string
          p_refund_id: string
        }
        Returns: string
      }
      record_system_event: {
        Args: {
          p_action: string
          p_details?: Json
          p_module: string
          p_resource_id?: string
          p_resource_type: string
        }
        Returns: string
      }
      release_developer_account: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      save_employee_profile: {
        Args: {
          p_full_name: string
          p_role: string
          p_status?: string
          p_user_id: string
        }
        Returns: string
      }
      save_product_catalog_item: { Args: { p_product: Json }; Returns: string }
      save_product_catalog_item_core: {
        Args: { p_product: Json }
        Returns: string
      }
      sync_completed_order: {
        Args: {
          p_amount_tendered_minor_units: number
          p_client_created_at: string
          p_device_id: string
          p_lines: Json
          p_order_id: string
          p_order_type: string
        }
        Returns: {
          order_id: string
          order_number_seq: number
          total_minor_units: number
        }[]
      }
      sync_completed_order_core: {
        Args: {
          p_amount_tendered_minor_units: number
          p_client_created_at: string
          p_device_id: string
          p_lines: Json
          p_order_id: string
          p_order_type: string
        }
        Returns: {
          order_id: string
          order_number_seq: number
          total_minor_units: number
        }[]
      }
      validate_employee_module_permissions: {
        Args: { p_module_keys: Json }
        Returns: undefined
      }
      void_order: {
        Args: { p_order_id: string; p_reason: string; p_refund_id: string }
        Returns: string
      }
      void_order_core: {
        Args: { p_order_id: string; p_reason: string; p_refund_id: string }
        Returns: string
      }
      write_system_log: {
        Args: {
          p_action: string
          p_actor_user_id: string
          p_description: string
          p_details?: Json
          p_module: string
          p_resource_id: string
          p_resource_type: string
          p_severity: string
          p_status: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
