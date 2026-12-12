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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          changes: Json | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          changes?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          changes?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
        }
        Relationships: []
      }
      attendance_logs: {
        Row: {
          created_at: string
          holiday_label: string | null
          id: string
          is_holiday: boolean
          is_late: boolean
          is_overtime: boolean
          log_date: string
          notes: string | null
          overtime_reviewed_at: string | null
          overtime_reviewed_by: string | null
          overtime_status: string
          staff_id: string
          staff_name: string
          time_in: string | null
          time_out: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holiday_label?: string | null
          id?: string
          is_holiday?: boolean
          is_late?: boolean
          is_overtime?: boolean
          log_date: string
          notes?: string | null
          overtime_reviewed_at?: string | null
          overtime_reviewed_by?: string | null
          overtime_status?: string
          staff_id: string
          staff_name: string
          time_in?: string | null
          time_out?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          holiday_label?: string | null
          id?: string
          is_holiday?: boolean
          is_late?: boolean
          is_overtime?: boolean
          log_date?: string
          notes?: string | null
          overtime_reviewed_at?: string | null
          overtime_reviewed_by?: string | null
          overtime_status?: string
          staff_id?: string
          staff_name?: string
          time_in?: string | null
          time_out?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      chat_members: {
        Row: {
          id: string
          joined_at: string
          thread_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          thread_id: string
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_threads: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_group: boolean
          last_message_at: string
          name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_group?: boolean
          last_message_at?: string
          name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_group?: boolean
          last_message_at?: string
          name?: string | null
        }
        Relationships: []
      }
      client_inquiries: {
        Row: {
          ai_toggle: string | null
          brand: string | null
          client_name: string
          contact_number: string | null
          created_at: string
          device_type: string | null
          email: string | null
          id: string
          initial_payment: number | null
          inquiry_id: string
          issue_description: string | null
          mode_of_transfer: string | null
          model: string | null
          notes: string | null
          part_id: string | null
          pre_order: string | null
          service_id: string | null
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_toggle?: string | null
          brand?: string | null
          client_name: string
          contact_number?: string | null
          created_at?: string
          device_type?: string | null
          email?: string | null
          id?: string
          initial_payment?: number | null
          inquiry_id: string
          issue_description?: string | null
          mode_of_transfer?: string | null
          model?: string | null
          notes?: string | null
          part_id?: string | null
          pre_order?: string | null
          service_id?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          ai_toggle?: string | null
          brand?: string | null
          client_name?: string
          contact_number?: string | null
          created_at?: string
          device_type?: string | null
          email?: string | null
          id?: string
          initial_payment?: number | null
          inquiry_id?: string
          issue_description?: string | null
          mode_of_transfer?: string | null
          model?: string | null
          notes?: string | null
          part_id?: string | null
          pre_order?: string | null
          service_id?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          address: string | null
          client_id: string
          contact_number: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          client_id: string
          contact_number?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          address?: string | null
          client_id?: string
          contact_number?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      closed_dates: {
        Row: {
          closed_date: string
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          closed_date: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
        }
        Update: {
          closed_date?: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
        }
        Relationships: []
      }
      companies: {
        Row: {
          billing_address: string | null
          contact_number: string | null
          contact_person: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          public_token: string
          tin: string | null
          updated_at: string
          vat_default: boolean
        }
        ComputedFields: never
        Insert: {
          billing_address?: string | null
          contact_number?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          public_token?: string
          tin?: string | null
          updated_at?: string
          vat_default?: boolean
        }
        Update: {
          billing_address?: string | null
          contact_number?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          public_token?: string
          tin?: string | null
          updated_at?: string
          vat_default?: boolean
        }
        Relationships: []
      }
      company_batches: {
        Row: {
          company_id: string
          created_at: string
          id: string
          label: string
          received_date: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          label: string
          received_date?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          label?: string
          received_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_batches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_quotations: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          final_amount: number
          id: string
          mode: string
          payload: NonNullable<Json>
          quotation_no: string
          service_ids: string[]
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          final_amount?: number
          id?: string
          mode?: string
          payload?: NonNullable<Json>
          quotation_no: string
          service_ids?: string[]
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          final_amount?: number
          id?: string
          mode?: string
          payload?: NonNullable<Json>
          quotation_no?: string
          service_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "company_quotations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      device_catalog: {
        Row: {
          brand: string | null
          created_at: string
          id: string
          kind: string
          updated_at: string
          usage_count: number
          value: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          created_at?: string
          id?: string
          kind: string
          updated_at?: string
          usage_count?: number
          value: string
        }
        Update: {
          brand?: string | null
          created_at?: string
          id?: string
          kind?: string
          updated_at?: string
          usage_count?: number
          value?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          description: string | null
          expense_date: string
          expense_id: string
          fund_id: string | null
          fund_name: string | null
          id: string
          payment_method: string | null
          receipt_path: string | null
          updated_at: string
          vendor: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          expense_date?: string
          expense_id: string
          fund_id?: string | null
          fund_name?: string | null
          id?: string
          payment_method?: string | null
          receipt_path?: string | null
          updated_at?: string
          vendor?: string | null
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          expense_date?: string
          expense_id?: string
          fund_id?: string | null
          fund_name?: string | null
          id?: string
          payment_method?: string | null
          receipt_path?: string | null
          updated_at?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_fund_id_fkey"
            columns: ["fund_id"]
            isOneToOne: false
            referencedRelation: "funds"
            referencedColumns: ["id"]
          },
        ]
      }
      fast_moving_parts: {
        Row: {
          brand: string | null
          category: string | null
          color: string | null
          cost_price: number
          created_at: string
          device_model: string | null
          id: string
          notes: string | null
          part_id: string
          part_name: string
          quantity: number
          selling_price: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          category?: string | null
          color?: string | null
          cost_price?: number
          created_at?: string
          device_model?: string | null
          id?: string
          notes?: string | null
          part_id: string
          part_name: string
          quantity?: number
          selling_price?: number
          status?: string
          updated_at?: string
        }
        Update: {
          brand?: string | null
          category?: string | null
          color?: string | null
          cost_price?: number
          created_at?: string
          device_model?: string | null
          id?: string
          notes?: string | null
          part_id?: string
          part_name?: string
          quantity?: number
          selling_price?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      funds: {
        Row: {
          balance: number
          created_at: string
          currency: string
          id: string
          name: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          currency?: string
          id?: string
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          balance?: number
          created_at?: string
          currency?: string
          id?: string
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      interim_reports: {
        Row: {
          ai_interim_report: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          decided_at: string | null
          decision_note: string | null
          id: string
          interim_breakdown_text: string | null
          interim_diagnosis: string | null
          interim_summary: string | null
          interim_warranty: string | null
          round: number
          service_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_interim_report?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          decided_at?: string | null
          decision_note?: string | null
          id?: string
          interim_breakdown_text?: string | null
          interim_diagnosis?: string | null
          interim_summary?: string | null
          interim_warranty?: string | null
          round: number
          service_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          ai_interim_report?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          decided_at?: string | null
          decision_note?: string | null
          id?: string
          interim_breakdown_text?: string | null
          interim_diagnosis?: string | null
          interim_summary?: string | null
          interim_warranty?: string | null
          round?: number
          service_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      inventory_parts: {
        Row: {
          brand: string | null
          category: string | null
          color: string | null
          cost_price: number
          created_at: string
          date_ordered: string | null
          device_model: string | null
          id: string
          location: string | null
          notes: string | null
          part_id: string
          part_name: string
          part_type: string | null
          quantity: number
          reorder_level: number
          selling_price: number
          status: string
          supplier: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          category?: string | null
          color?: string | null
          cost_price?: number
          created_at?: string
          date_ordered?: string | null
          device_model?: string | null
          id?: string
          location?: string | null
          notes?: string | null
          part_id: string
          part_name: string
          part_type?: string | null
          quantity?: number
          reorder_level?: number
          selling_price?: number
          status?: string
          supplier?: string | null
          updated_at?: string
        }
        Update: {
          brand?: string | null
          category?: string | null
          color?: string | null
          cost_price?: number
          created_at?: string
          date_ordered?: string | null
          device_model?: string | null
          id?: string
          location?: string | null
          notes?: string | null
          part_id?: string
          part_name?: string
          part_type?: string | null
          quantity?: number
          reorder_level?: number
          selling_price?: number
          status?: string
          supplier?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      kiosk_devices: {
        Row: {
          allowed_ip: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          label: string
          last_seen_at: string | null
          last_seen_ip: string | null
          purpose: string
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_ip?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label: string
          last_seen_at?: string | null
          last_seen_ip?: string | null
          purpose?: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          allowed_ip?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label?: string
          last_seen_at?: string | null
          last_seen_ip?: string | null
          purpose?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          attachment_kind: string | null
          attachment_path: string | null
          body: string | null
          created_at: string
          id: string
          reply_to: string | null
          sender_id: string
          sender_name: string | null
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_kind?: string | null
          attachment_path?: string | null
          body?: string | null
          created_at?: string
          id?: string
          reply_to?: string | null
          sender_id: string
          sender_name?: string | null
          thread_id: string
        }
        Update: {
          attachment_kind?: string | null
          attachment_path?: string | null
          body?: string | null
          created_at?: string
          id?: string
          reply_to?: string | null
          sender_id?: string
          sender_name?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          category: string
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string
          read_at: string | null
          recipient_id: string | null
          recipient_name: string | null
          service_id: string | null
          thread_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message: string
          read_at?: string | null
          recipient_id?: string | null
          recipient_name?: string | null
          service_id?: string | null
          thread_id?: string | null
          title: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string
          read_at?: string | null
          recipient_id?: string | null
          recipient_name?: string | null
          service_id?: string | null
          thread_id?: string | null
          title?: string
        }
        Relationships: []
      }
      part_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          notes: string | null
          part_id: string | null
          performed_by: string | null
          performed_by_name: string | null
          quantity: number | null
          service_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          notes?: string | null
          part_id?: string | null
          performed_by?: string | null
          performed_by_name?: string | null
          quantity?: number | null
          service_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          notes?: string | null
          part_id?: string | null
          performed_by?: string | null
          performed_by_name?: string | null
          quantity?: number | null
          service_id?: string | null
        }
        Relationships: []
      }
      part_requests: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by_name: string | null
          after_lock: boolean
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          brand: string | null
          cancelled_at: string | null
          cancelled_reason: string | null
          created_at: string
          defect_note: string | null
          defect_status: string | null
          defect_updated_at: string | null
          defect_updated_by_name: string | null
          device_model: string | null
          id: string
          inquiry_id: string | null
          inventory_remarks: string | null
          kind: string
          notes: string | null
          part_id: string | null
          part_name: string | null
          po_number: string | null
          quantity: number
          request_id: string
          requested_by: string | null
          requested_by_name: string | null
          return_reason: string | null
          service_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by_name?: string | null
          after_lock?: boolean
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          brand?: string | null
          cancelled_at?: string | null
          cancelled_reason?: string | null
          created_at?: string
          defect_note?: string | null
          defect_status?: string | null
          defect_updated_at?: string | null
          defect_updated_by_name?: string | null
          device_model?: string | null
          id?: string
          inquiry_id?: string | null
          inventory_remarks?: string | null
          kind?: string
          notes?: string | null
          part_id?: string | null
          part_name?: string | null
          po_number?: string | null
          quantity?: number
          request_id: string
          requested_by?: string | null
          requested_by_name?: string | null
          return_reason?: string | null
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by_name?: string | null
          after_lock?: boolean
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          brand?: string | null
          cancelled_at?: string | null
          cancelled_reason?: string | null
          created_at?: string
          defect_note?: string | null
          defect_status?: string | null
          defect_updated_at?: string | null
          defect_updated_by_name?: string | null
          device_model?: string | null
          id?: string
          inquiry_id?: string | null
          inventory_remarks?: string | null
          kind?: string
          notes?: string | null
          part_id?: string | null
          part_name?: string | null
          po_number?: string | null
          quantity?: number
          request_id?: string
          requested_by?: string | null
          requested_by_name?: string | null
          return_reason?: string | null
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      pickup_schedules: {
        Row: {
          address: string | null
          cancel_reason: string | null
          city: string | null
          client_instructions: string | null
          client_name: string
          completed_at: string | null
          contact_number: string | null
          cost: number | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          delivery_payment: string | null
          device_label: string | null
          id: string
          inclusion: string | null
          kind: string
          notes: string | null
          repair_payment: string | null
          reschedule_reason: string | null
          rescheduled_from: string | null
          schedule_date: string
          service_id: string | null
          status: string
          technician: string | null
          time_window: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          cancel_reason?: string | null
          city?: string | null
          client_instructions?: string | null
          client_name: string
          completed_at?: string | null
          contact_number?: string | null
          cost?: number | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          delivery_payment?: string | null
          device_label?: string | null
          id?: string
          inclusion?: string | null
          kind?: string
          notes?: string | null
          repair_payment?: string | null
          reschedule_reason?: string | null
          rescheduled_from?: string | null
          schedule_date: string
          service_id?: string | null
          status?: string
          technician?: string | null
          time_window?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          cancel_reason?: string | null
          city?: string | null
          client_instructions?: string | null
          client_name?: string
          completed_at?: string | null
          contact_number?: string | null
          cost?: number | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          delivery_payment?: string | null
          device_label?: string | null
          id?: string
          inclusion?: string | null
          kind?: string
          notes?: string | null
          repair_payment?: string | null
          reschedule_reason?: string | null
          rescheduled_from?: string | null
          schedule_date?: string
          service_id?: string | null
          status?: string
          technician?: string | null
          time_window?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          department: string | null
          id: string
          name: string
          salary: number
          salary_type: string
          staff_id: string | null
          status: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department?: string | null
          id: string
          name?: string
          salary?: number
          salary_type?: string
          staff_id?: string | null
          status?: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          created_at?: string
          department?: string | null
          id?: string
          name?: string
          salary?: number
          salary_type?: string
          staff_id?: string | null
          status?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      purchase_order_lines: {
        Row: {
          brand: string | null
          color: string | null
          created_at: string
          device_model: string | null
          device_type: string | null
          id: string
          line_no: number
          notes: string | null
          part_id: string | null
          part_name: string
          po_id: string
          quantity: number
          received_cost: number
          received_qty: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          color?: string | null
          created_at?: string
          device_model?: string | null
          device_type?: string | null
          id?: string
          line_no: number
          notes?: string | null
          part_id?: string | null
          part_name: string
          po_id: string
          quantity: number
          received_cost?: number
          received_qty?: number
          unit_cost?: number
        }
        Update: {
          brand?: string | null
          color?: string | null
          created_at?: string
          device_model?: string | null
          device_type?: string | null
          id?: string
          line_no?: number
          notes?: string | null
          part_id?: string | null
          part_name?: string
          po_id?: string
          quantity?: number
          received_cost?: number
          received_qty?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_lines_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_receipt_lines: {
        Row: {
          id: string
          line_id: string
          part_id: string | null
          quantity: number
          receipt_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          line_id: string
          part_id?: string | null
          quantity: number
          receipt_id: string
          unit_cost?: number
        }
        Update: {
          id?: string
          line_id?: string
          part_id?: string | null
          quantity?: number
          receipt_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_receipt_lines_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "purchase_order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_receipt_lines_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "purchase_order_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_receipts: {
        Row: {
          id: string
          notes: string | null
          other_charges: number
          po_id: string
          receipt_key: string
          received_at: string
          received_by: string | null
          received_by_name: string | null
          reference: string | null
          shipping_fee: number
          tax_amount: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          notes?: string | null
          other_charges?: number
          po_id: string
          receipt_key: string
          received_at?: string
          received_by?: string | null
          received_by_name?: string | null
          reference?: string | null
          shipping_fee?: number
          tax_amount?: number
        }
        Update: {
          id?: string
          notes?: string | null
          other_charges?: number
          po_id?: string
          receipt_key?: string
          received_at?: string
          received_by?: string | null
          received_by_name?: string | null
          reference?: string | null
          shipping_fee?: number
          tax_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_receipts_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by_name: string | null
          close_reason: string | null
          closed_at: string | null
          closed_by_name: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          expected_date: string | null
          fob: string | null
          id: string
          internal_notes: string | null
          notes: string | null
          order_date: string
          other_charges: number
          po_number: string
          requisitioner: string | null
          ship_to: string | null
          ship_via: string | null
          shipping_fee: number
          shipping_terms: string | null
          status: string
          submitted_at: string | null
          submitted_by_name: string | null
          supplier_address: string | null
          supplier_contact: string | null
          supplier_email: string | null
          supplier_id: string | null
          supplier_name: string
          supplier_phone: string | null
          tax_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_name?: string | null
          close_reason?: string | null
          closed_at?: string | null
          closed_by_name?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          expected_date?: string | null
          fob?: string | null
          id?: string
          internal_notes?: string | null
          notes?: string | null
          order_date?: string
          other_charges?: number
          po_number: string
          requisitioner?: string | null
          ship_to?: string | null
          ship_via?: string | null
          shipping_fee?: number
          shipping_terms?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by_name?: string | null
          supplier_address?: string | null
          supplier_contact?: string | null
          supplier_email?: string | null
          supplier_id?: string | null
          supplier_name?: string
          supplier_phone?: string | null
          tax_amount?: number
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_name?: string | null
          close_reason?: string | null
          closed_at?: string | null
          closed_by_name?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          expected_date?: string | null
          fob?: string | null
          id?: string
          internal_notes?: string | null
          notes?: string | null
          order_date?: string
          other_charges?: number
          po_number?: string
          requisitioner?: string | null
          ship_to?: string | null
          ship_via?: string | null
          shipping_fee?: number
          shipping_terms?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by_name?: string | null
          supplier_address?: string | null
          supplier_contact?: string | null
          supplier_email?: string | null
          supplier_id?: string | null
          supplier_name?: string
          supplier_phone?: string | null
          tax_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_entries: {
        Row: {
          brand: string | null
          chief_complaint: string | null
          client_name: string
          contact_number: string | null
          created_at: string
          device_type: string | null
          display_code: string | null
          form_payload: NonNullable<Json>
          id: string
          kind: string
          model: string | null
          queue_number: number
          service_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          chief_complaint?: string | null
          client_name: string
          contact_number?: string | null
          created_at?: string
          device_type?: string | null
          display_code?: string | null
          form_payload?: NonNullable<Json>
          id?: string
          kind?: string
          model?: string | null
          queue_number?: number
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          brand?: string | null
          chief_complaint?: string | null
          client_name?: string
          contact_number?: string | null
          created_at?: string
          device_type?: string | null
          display_code?: string | null
          form_payload?: NonNullable<Json>
          id?: string
          kind?: string
          model?: string | null
          queue_number?: number
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      read_receipts: {
        Row: {
          id: string
          message_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          message_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          id?: string
          message_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "read_receipts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      salary_deductions: {
        Row: {
          amount: number
          applied_to_period: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          id: string
          reason: string
          service_id: string | null
          staff_id: string
          staff_name: string
          status: string
          transaction_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          applied_to_period?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          id?: string
          reason: string
          service_id?: string | null
          staff_id: string
          staff_name: string
          status?: string
          transaction_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          applied_to_period?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          id?: string
          reason?: string
          service_id?: string | null
          staff_id?: string
          staff_name?: string
          status?: string
          transaction_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      salary_disbursements: {
        Row: {
          additional_deductions: NonNullable<Json>
          bonus_allowance: number
          contribution_pagibig: number
          contribution_philhealth: number
          contribution_sss: number
          created_at: string
          daily_rate: number
          days_present: number
          disbursed_at: string | null
          disbursed_by: string | null
          gross_pay: number
          id: string
          monthly_salary: number
          net_pay: number
          notes: string | null
          other_deductions: number
          overtime_hours: number
          overtime_pay: number
          payout_transaction_id: string | null
          period_end: string
          period_label: string
          period_start: string
          service_allocations: NonNullable<Json>
          staff_id: string
          staff_name: string
          status: string
          total_deductions: number
          updated_at: string
          workdays_in_period: number
        }
        ComputedFields: never
        Insert: {
          additional_deductions?: NonNullable<Json>
          bonus_allowance?: number
          contribution_pagibig?: number
          contribution_philhealth?: number
          contribution_sss?: number
          created_at?: string
          daily_rate?: number
          days_present?: number
          disbursed_at?: string | null
          disbursed_by?: string | null
          gross_pay?: number
          id?: string
          monthly_salary?: number
          net_pay?: number
          notes?: string | null
          other_deductions?: number
          overtime_hours?: number
          overtime_pay?: number
          payout_transaction_id?: string | null
          period_end: string
          period_label: string
          period_start: string
          service_allocations?: NonNullable<Json>
          staff_id: string
          staff_name: string
          status?: string
          total_deductions?: number
          updated_at?: string
          workdays_in_period?: number
        }
        Update: {
          additional_deductions?: NonNullable<Json>
          bonus_allowance?: number
          contribution_pagibig?: number
          contribution_philhealth?: number
          contribution_sss?: number
          created_at?: string
          daily_rate?: number
          days_present?: number
          disbursed_at?: string | null
          disbursed_by?: string | null
          gross_pay?: number
          id?: string
          monthly_salary?: number
          net_pay?: number
          notes?: string | null
          other_deductions?: number
          overtime_hours?: number
          overtime_pay?: number
          payout_transaction_id?: string | null
          period_end?: string
          period_label?: string
          period_start?: string
          service_allocations?: NonNullable<Json>
          staff_id?: string
          staff_name?: string
          status?: string
          total_deductions?: number
          updated_at?: string
          workdays_in_period?: number
        }
        Relationships: [
          {
            foreignKeyName: "salary_disbursements_payout_transaction_id_fkey"
            columns: ["payout_transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_disbursements_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_breakdowns: {
        Row: {
          cost: number
          created_at: string
          created_by: string | null
          id: string
          service_id: string
          service_name: string
          technician_id: string | null
          technician_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost?: number
          created_at?: string
          created_by?: string | null
          id?: string
          service_id: string
          service_name?: string
          technician_id?: string | null
          technician_name?: string
          updated_at?: string
        }
        Update: {
          cost?: number
          created_at?: string
          created_by?: string | null
          id?: string
          service_id?: string
          service_name?: string
          technician_id?: string | null
          technician_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      service_files: {
        Row: {
          bucket: string
          filename: string | null
          id: string
          kind: Database["public"]["Enums"]["service_file_kind"]
          mime_type: string | null
          service_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          bucket: string
          filename?: string | null
          id?: string
          kind: Database["public"]["Enums"]["service_file_kind"]
          mime_type?: string | null
          service_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          bucket?: string
          filename?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["service_file_kind"]
          mime_type?: string | null
          service_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_files_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["service_id"]
          },
        ]
      }
      services: {
        Row: {
          acknowledgements: NonNullable<Json>
          address: string | null
          admin_reps: string[]
          ai_interim_report: string | null
          ai_report: string | null
          ai_toggle: string | null
          approval_locked: boolean
          approved_services: string[]
          auto_approve_diagnosis: boolean
          brand: string | null
          chief_complaint: string | null
          client_approved_at: string | null
          client_id: string | null
          client_name: string
          client_type: string | null
          color: string | null
          company_batch_id: string | null
          company_id: string | null
          company_location: string | null
          conditions: NonNullable<Json>
          contact_number: string | null
          created_at: string
          date_completed: string | null
          date_received: string
          device_accessories: string[]
          device_annotation_notes: string | null
          device_annotation_path: string | null
          device_back_at: string | null
          device_notes: string | null
          device_out_with_client: boolean
          device_password: string | null
          device_report_folder_url: string | null
          device_type: string | null
          diagnosis: string | null
          diagnosis_breakdown_text: string | null
          diagnosis_other_notes: string | null
          diagnosis_summary: string | null
          diagnosis_warranty: string | null
          discount: number
          drive_folder_url: string | null
          email: string | null
          estimated_completion: string | null
          estimated_cost: number
          final_cost: number
          has_device_accessory: boolean
          has_pre_order: boolean
          id: string
          initial_payment: number
          interim_approved_at: string | null
          interim_breakdown_text: string | null
          interim_created_at: string | null
          interim_diagnosis: string | null
          interim_needed: boolean
          interim_summary: string | null
          interim_warranty: string | null
          internal_admin_notes: string | null
          internal_technician_notes: string | null
          is_backjob: boolean
          is_on_hold: boolean
          is_released: boolean
          issue_description: string | null
          labor_cost: number
          last_updated: string
          linked_service_id: string | null
          memory: string | null
          mode_of_transfer: string | null
          model: string | null
          needs_individual_quote: boolean
          on_hold_reason: string | null
          part_id: string | null
          parts_cost: number
          parts_ordered: boolean
          parts_used: string[]
          payment_status: string | null
          pending_services: string[]
          pre_order: string | null
          priority: string | null
          quotation_request_status: string | null
          quoted_breakdown: NonNullable<Json>
          receiving_staff: string | null
          released_at: string | null
          remarks: string | null
          repair_approved_at: string | null
          repair_time_frame: string | null
          rto_reason: string | null
          rush_fee: boolean
          serial_number: string | null
          service: string | null
          service_cost: number
          service_date: string | null
          service_id: string
          signature_path: string | null
          source: string | null
          status: Database["public"]["Enums"]["service_status"]
          target_date: string | null
          target_date_auto: boolean
          target_review_pending: boolean
          technician_departments: string[]
          technician_diagnosis: string | null
          technician_report: string | null
          technicians: string[]
          total_cost: number
          username: string | null
          vat_requested: boolean
          waiting_for_parts: boolean
          waiting_parts_note: string | null
          waiting_parts_note_tech: string | null
          warranty_terms: NonNullable<Json>
          within_day_missed_at: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledgements?: NonNullable<Json>
          address?: string | null
          admin_reps?: string[]
          ai_interim_report?: string | null
          ai_report?: string | null
          ai_toggle?: string | null
          approval_locked?: boolean
          approved_services?: string[]
          auto_approve_diagnosis?: boolean
          brand?: string | null
          chief_complaint?: string | null
          client_approved_at?: string | null
          client_id?: string | null
          client_name: string
          client_type?: string | null
          color?: string | null
          company_batch_id?: string | null
          company_id?: string | null
          company_location?: string | null
          conditions?: NonNullable<Json>
          contact_number?: string | null
          created_at?: string
          date_completed?: string | null
          date_received?: string
          device_accessories?: string[]
          device_annotation_notes?: string | null
          device_annotation_path?: string | null
          device_back_at?: string | null
          device_notes?: string | null
          device_out_with_client?: boolean
          device_password?: string | null
          device_report_folder_url?: string | null
          device_type?: string | null
          diagnosis?: string | null
          diagnosis_breakdown_text?: string | null
          diagnosis_other_notes?: string | null
          diagnosis_summary?: string | null
          diagnosis_warranty?: string | null
          discount?: number
          drive_folder_url?: string | null
          email?: string | null
          estimated_completion?: string | null
          estimated_cost?: number
          final_cost?: number
          has_device_accessory?: boolean
          has_pre_order?: boolean
          id?: string
          initial_payment?: number
          interim_approved_at?: string | null
          interim_breakdown_text?: string | null
          interim_created_at?: string | null
          interim_diagnosis?: string | null
          interim_needed?: boolean
          interim_summary?: string | null
          interim_warranty?: string | null
          internal_admin_notes?: string | null
          internal_technician_notes?: string | null
          is_backjob?: boolean
          is_on_hold?: boolean
          is_released?: boolean
          issue_description?: string | null
          labor_cost?: number
          last_updated?: string
          linked_service_id?: string | null
          memory?: string | null
          mode_of_transfer?: string | null
          model?: string | null
          needs_individual_quote?: boolean
          on_hold_reason?: string | null
          part_id?: string | null
          parts_cost?: number
          parts_ordered?: boolean
          parts_used?: string[]
          payment_status?: string | null
          pending_services?: string[]
          pre_order?: string | null
          priority?: string | null
          quotation_request_status?: string | null
          quoted_breakdown?: NonNullable<Json>
          receiving_staff?: string | null
          released_at?: string | null
          remarks?: string | null
          repair_approved_at?: string | null
          repair_time_frame?: string | null
          rto_reason?: string | null
          rush_fee?: boolean
          serial_number?: string | null
          service?: string | null
          service_cost?: number
          service_date?: string | null
          service_id: string
          signature_path?: string | null
          source?: string | null
          status?: Database["public"]["Enums"]["service_status"]
          target_date?: string | null
          target_date_auto?: boolean
          target_review_pending?: boolean
          technician_departments?: string[]
          technician_diagnosis?: string | null
          technician_report?: string | null
          technicians?: string[]
          total_cost?: number
          username?: string | null
          vat_requested?: boolean
          waiting_for_parts?: boolean
          waiting_parts_note?: string | null
          waiting_parts_note_tech?: string | null
          warranty_terms?: NonNullable<Json>
          within_day_missed_at?: string | null
        }
        Update: {
          acknowledgements?: NonNullable<Json>
          address?: string | null
          admin_reps?: string[]
          ai_interim_report?: string | null
          ai_report?: string | null
          ai_toggle?: string | null
          approval_locked?: boolean
          approved_services?: string[]
          auto_approve_diagnosis?: boolean
          brand?: string | null
          chief_complaint?: string | null
          client_approved_at?: string | null
          client_id?: string | null
          client_name?: string
          client_type?: string | null
          color?: string | null
          company_batch_id?: string | null
          company_id?: string | null
          company_location?: string | null
          conditions?: NonNullable<Json>
          contact_number?: string | null
          created_at?: string
          date_completed?: string | null
          date_received?: string
          device_accessories?: string[]
          device_annotation_notes?: string | null
          device_annotation_path?: string | null
          device_back_at?: string | null
          device_notes?: string | null
          device_out_with_client?: boolean
          device_password?: string | null
          device_report_folder_url?: string | null
          device_type?: string | null
          diagnosis?: string | null
          diagnosis_breakdown_text?: string | null
          diagnosis_other_notes?: string | null
          diagnosis_summary?: string | null
          diagnosis_warranty?: string | null
          discount?: number
          drive_folder_url?: string | null
          email?: string | null
          estimated_completion?: string | null
          estimated_cost?: number
          final_cost?: number
          has_device_accessory?: boolean
          has_pre_order?: boolean
          id?: string
          initial_payment?: number
          interim_approved_at?: string | null
          interim_breakdown_text?: string | null
          interim_created_at?: string | null
          interim_diagnosis?: string | null
          interim_needed?: boolean
          interim_summary?: string | null
          interim_warranty?: string | null
          internal_admin_notes?: string | null
          internal_technician_notes?: string | null
          is_backjob?: boolean
          is_on_hold?: boolean
          is_released?: boolean
          issue_description?: string | null
          labor_cost?: number
          last_updated?: string
          linked_service_id?: string | null
          memory?: string | null
          mode_of_transfer?: string | null
          model?: string | null
          needs_individual_quote?: boolean
          on_hold_reason?: string | null
          part_id?: string | null
          parts_cost?: number
          parts_ordered?: boolean
          parts_used?: string[]
          payment_status?: string | null
          pending_services?: string[]
          pre_order?: string | null
          priority?: string | null
          quotation_request_status?: string | null
          quoted_breakdown?: NonNullable<Json>
          receiving_staff?: string | null
          released_at?: string | null
          remarks?: string | null
          repair_approved_at?: string | null
          repair_time_frame?: string | null
          rto_reason?: string | null
          rush_fee?: boolean
          serial_number?: string | null
          service?: string | null
          service_cost?: number
          service_date?: string | null
          service_id?: string
          signature_path?: string | null
          source?: string | null
          status?: Database["public"]["Enums"]["service_status"]
          target_date?: string | null
          target_date_auto?: boolean
          target_review_pending?: boolean
          technician_departments?: string[]
          technician_diagnosis?: string | null
          technician_report?: string | null
          technicians?: string[]
          total_cost?: number
          username?: string | null
          vat_requested?: boolean
          waiting_for_parts?: boolean
          waiting_parts_note?: string | null
          waiting_parts_note_tech?: string | null
          warranty_terms?: NonNullable<Json>
          within_day_missed_at?: string | null
        }
        Relationships: []
      }
      staff_leaves: {
        Row: {
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          leave_type: string
          notes: string | null
          staff_id: string
          staff_name: string
          start_date: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          leave_type?: string
          notes?: string | null
          staff_id: string
          staff_name: string
          start_date: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          leave_type?: string
          notes?: string | null
          staff_id?: string
          staff_name?: string
          start_date?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          created_at: string
          delta: number
          id: string
          movement_type: string
          notes: string | null
          part_id: string | null
          part_name: string | null
          part_source: string
          quantity_after: number
          quantity_before: number
          review_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_name: string | null
          service_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          delta?: number
          id?: string
          movement_type: string
          notes?: string | null
          part_id?: string | null
          part_name?: string | null
          part_source?: string
          quantity_after?: number
          quantity_before?: number
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          service_id?: string | null
          status?: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          delta?: number
          id?: string
          movement_type?: string
          notes?: string | null
          part_id?: string | null
          part_name?: string | null
          part_source?: string
          quantity_after?: number
          quantity_before?: number
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          service_id?: string | null
          status?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          address: string | null
          contact_person: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          category: string | null
          client_name: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          description: string | null
          fund_id: string | null
          fund_name: string | null
          id: string
          payment_method: string | null
          service_id: string | null
          status: string
          transaction_date: string
          transaction_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          fund_id?: string | null
          fund_name?: string | null
          id?: string
          payment_method?: string | null
          service_id?: string | null
          status?: string
          transaction_date?: string
          transaction_id: string
          type: string
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          fund_id?: string | null
          fund_name?: string | null
          id?: string
          payment_method?: string | null
          service_id?: string | null
          status?: string
          transaction_date?: string
          transaction_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_fund_id_fkey"
            columns: ["fund_id"]
            isOneToOne: false
            referencedRelation: "funds"
            referencedColumns: ["id"]
          },
        ]
      }
      typing_indicators: {
        Row: {
          thread_id: string
          updated_at: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          thread_id: string
          updated_at?: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          thread_id?: string
          updated_at?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "typing_indicators_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      actor_label: { Args: { _uid: string }; Returns: Record<string, unknown> }
      approve_part_request: {
        Args: { _id: string; _part_id?: string; _quantity?: number }
        Returns: Json
      }
      approve_part_return: { Args: { _id: string }; Returns: Json }
      create_service_atomic: {
        Args: { _payload: Json; _queue_id?: string }
        Returns: string
      }
      delete_service_permanently: {
        Args: { _service_id: string }
        Returns: Json
      }
      find_or_create_dm_thread: {
        Args: { _other_user_id: string }
        Returns: string
      }
      generate_service_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_name: { Args: Record<PropertyKey, never>; Returns: string }
      get_staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          id: string
          name: string
          role: string
          staff_id: string
          status: string
          username: string
        }[]
      }
      has_inventory_access: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_management: { Args: { _user_id: string }; Returns: boolean }
      is_assigned_technician: {
        Args: { _technicians: string[] }
        Returns: boolean
      }
      is_thread_member: {
        Args: { _thread_id: string; _user_id: string }
        Returns: boolean
      }
      notify_inventory_staff: {
        Args: {
          _exclude: string
          _include_management: boolean
          _link: string
          _message: string
          _service_id: string
          _title: string
        }
        Returns: undefined
      }
      part_line_id: { Args: { _line: string }; Returns: string }
      part_line_qty: { Args: { _line: string }; Returns: number }
      part_request_ticket_flags: {
        Args: { _service_id: string }
        Returns: {
          managed: boolean
          ordered: boolean
          waiting: boolean
        }[]
      }
      parts_locked_status: { Args: { _status: string }; Returns: boolean }
      parts_no_additions_status: { Args: { _status: string }; Returns: boolean }
      po_approve: { Args: { _id: string }; Returns: Json }
      po_cancel: { Args: { _id: string; _reason?: string }; Returns: undefined }
      po_close: { Args: { _id: string; _reason: string }; Returns: undefined }
      po_estimated_total: { Args: { _po_id: string }; Returns: number }
      po_log: {
        Args: { _action: string; _changes?: Json; _po_number: string }
        Returns: undefined
      }
      po_next_number: { Args: Record<PropertyKey, never>; Returns: string }
      po_notify: {
        Args: {
          _message: string
          _po_number: string
          _recipients: string[]
          _title: string
        }
        Returns: undefined
      }
      po_part_still_on_order: {
        Args: { _exclude_po: string; _part_id: string }
        Returns: boolean
      }
      po_receive: {
        Args: {
          _id: string
          _lines: Json
          _notes?: string
          _other_charges?: number
          _receipt_key: string
          _reference?: string
          _shipping_fee?: number
          _tax_amount?: number
        }
        Returns: Json
      }
      po_release_open_items: {
        Args: { _po_id: string; _po_number: string }
        Returns: undefined
      }
      po_save_draft: { Args: { _lines: Json; _po: Json }; Returns: Json }
      po_send_back: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      po_submit: { Args: { _id: string }; Returns: undefined }
      po_update_open: {
        Args: { _expected_date: string; _id: string; _internal_notes: string }
        Returns: undefined
      }
      public_client_services: {
        Args: { _client_id: string }
        Returns: {
          final_cost: number
          service: string
          service_cost: number
          service_id: string
          status: string
          target_date: string
        }[]
      }
      public_company_portal: { Args: { _token: string }; Returns: Json }
      public_release_summary: { Args: { _service_id: string }; Returns: Json }
      public_service_snapshot: { Args: { _service_id: string }; Returns: Json }
      public_service_snapshot_verified: {
        Args: { _last4: string; _service_id: string }
        Returns: Json
      }
      public_track_pin_matches: {
        Args: { _last4: string; _service_id: string }
        Returns: string
      }
      public_track_pin_status: {
        Args: { _service_id: string }
        Returns: string
      }
      register_requested_part: {
        Args: { _part: Json; _request_id: string }
        Returns: Json
      }
      review_stock_movement: {
        Args: { _approve: boolean; _ids: string[]; _reason?: string }
        Returns: number
      }
      save_salary_payout: { Args: { _payload: Json }; Returns: Json }
      set_defect_status: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: undefined
      }
      staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          id: string
          name: string
          role: string
          staff_id: string
          username: string
        }[]
      }
      target_date_from_time_frame: {
        Args: { _from: string; _time_frame: string }
        Returns: string
      }
      tidy_device_value: { Args: { _v: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "technician" | "management" | "inventory" | "delivery"
      service_file_kind:
        | "intake"
        | "quotation"
        | "signature"
        | "annotation"
        | "device_report"
        | "diagnosis_photo"
        | "receipt"
        | "warranty"
        | "interim_photo"
      service_status:
        | "Pending Diagnosis"
        | "Confirmed Diagnosis"
        | "Waiting to Proceed"
        | "Proceed Repair"
        | "Ongoing Service"
        | "Done Repair - Under Observation"
        | "Done Repair - For Release"
        | "Done Repair - Advise Client"
        | "Completed"
        | "Backjob"
        | "RTO"
        | "On Hold"
        | "Cancelled"
        | "RTO - ACTech"
        | "RTO - Client"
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
    Enums: {
      app_role: ["admin", "technician", "management", "inventory", "delivery"],
      service_file_kind: [
        "intake",
        "quotation",
        "signature",
        "annotation",
        "device_report",
        "diagnosis_photo",
        "receipt",
        "warranty",
        "interim_photo",
      ],
      service_status: [
        "Pending Diagnosis",
        "Confirmed Diagnosis",
        "Waiting to Proceed",
        "Proceed Repair",
        "Ongoing Service",
        "Done Repair - Under Observation",
        "Done Repair - For Release",
        "Done Repair - Advise Client",
        "Completed",
        "Backjob",
        "RTO",
        "On Hold",
        "Cancelled",
        "RTO - ACTech",
        "RTO - Client",
      ],
    },
  },
} as const
