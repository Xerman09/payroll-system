# Cooperative Savings and Loans System Guide

This document provides a comprehensive technical and operational reference for how the **Cooperative (COOP) Savings** and **Cooperative (COOP) Loans** modules function within the payroll system. It details the database tables, schema definitions, mathematical calculation formulas, membership registration workflows, payroll deduction processing, and manual payment tracking.

---

## 1. Architecture Overview & Table Summary

The payroll system manages Cooperative operations using a combination of dedicated membership tables, loan ledgers, transaction records, and payroll deduction lines.

```mermaid
erDiagram
    user ||--o{ coop_savings_membership : "enrolls in"
    user ||--o{ coop_savings_contribution : "makes manual contribution"
    coop_savings_membership ||--o{ coop_savings_contribution : "tracks deposits"
    
    user ||--o{ employee_loan : "borrows"
    employee_loan ||--o{ employee_loan_payment : "receives manual payment"
    
    payroll_run ||--o{ payroll_run_employee : "computes deductions"
    payroll_run_employee }o--|| coop_savings_membership : "accumulates savings"
    payroll_run_employee }o--|| employee_loan : "amortizes loan"
```

### Table Matrix

| Capability | Database Table | Purpose |
| :--- | :--- | :--- |
| **Coop Savings Membership** | `coop_savings_membership` | Stores employee membership profiles, target monthly savings, total accumulated savings, and status. |
| **Manual Savings Contribution** | `coop_savings_contribution` | Tracks over-the-counter / direct cash deposits towards a savings membership outside regular payroll runs. |
| **Coop Loans Ledger** | `employee_loan` (`loan_type='COOP'`) | Master record of employee loans, principal, 3% interest, monthly amortization schedule, balance, and status. |
| **Manual Loan Payments** | `employee_loan_payment` | Records direct cash payments or legacy onboarding payments against active loans. |
| **Payroll Deductions Record** | `payroll_run_employee` | Snapshot of payroll deductions per cutoff (`coop_savings`, `loan_coop` / `coop_loan`, and `breakdown_json`). |

---

## 2. Table Schemas & DDL Definitions

### 2.1. `coop_savings_membership`
Stores the active cooperative savings membership contract for each employee.

```sql
CREATE TABLE `coop_savings_membership` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL COMMENT 'FK to user.user_id',
  `membership_id` VARCHAR(50) NOT NULL COMMENT 'Formatted ID: COOP-YYYYMMDD-xxxxx',
  `monthly_amount` DECIMAL(10,2) NOT NULL COMMENT 'Total target savings deduction per month',
  `total_collection` DECIMAL(12,2) NOT NULL DEFAULT '0.00' COMMENT 'Lifetime accumulated savings balance',
  `total_months` INT NOT NULL DEFAULT '0' COMMENT 'Number of monthly periods collected',
  `start_date` DATE NOT NULL COMMENT 'Effective start date of membership deductions',
  `end_date` DATE NULL DEFAULT NULL COMMENT 'Optional termination or maturity date',
  `is_active` TINYINT(1) NOT NULL DEFAULT '1' COMMENT '1 = Active (deducted in payroll), 0 = Inactive',
  `created_by` INT NULL DEFAULT NULL COMMENT 'Admin/HR user who created record',
  `created_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_paid_cutoff_id` VARCHAR(255) NULL DEFAULT NULL COMMENT 'Payroll Ref No for idempotency check',
  `updated_by` INT NULL DEFAULT NULL,
  `updated_date` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `idx_membership_id` (`membership_id`) USING BTREE,
  INDEX `idx_user_active` (`user_id`, `is_active`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

### 2.2. `coop_savings_contribution`
Used for recording ad-hoc or direct over-the-counter cash deposits into an employee's savings account.

```sql
CREATE TABLE `coop_savings_contribution` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `membership_id` BIGINT UNSIGNED NOT NULL COMMENT 'FK to coop_savings_membership.id',
  `user_id` INT NOT NULL COMMENT 'FK to user.user_id',
  `period_month` DATE NOT NULL COMMENT 'Month date (e.g. 2026-01-01)',
  `amount` DECIMAL(10,2) NOT NULL COMMENT 'Deposit amount',
  `reference_no` VARCHAR(100) NULL DEFAULT NULL COMMENT 'Deposit Slip / Official Receipt No.',
  `remarks` VARCHAR(255) NULL DEFAULT NULL,
  `posted_by` INT NULL DEFAULT NULL,
  `posted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `idx_coop_contrib_member` (`membership_id`) USING BTREE,
  INDEX `idx_coop_contrib_user_period` (`user_id`, `period_month`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

### 2.3. `employee_loan` (`loan_type = 'COOP'`)
Stores employee loans. Cooperative loans use `loan_type = 'COOP'` and apply a standard 3.00% advance deduction interest rate.

```sql
CREATE TABLE `employee_loan` (
  `loan_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL COMMENT 'FK to user.user_id',
  `loan_type` ENUM('VALE','CAR LOAN','COOP','ELECTRONICS') NOT NULL DEFAULT 'COOP',
  `loan_amount` DECIMAL(12,2) NOT NULL COMMENT 'Gross principal loan amount',
  `interest_rate` DECIMAL(5,2) NOT NULL DEFAULT '3.00' COMMENT 'Interest percentage (default 3.00%)',
  `interest_amount` DECIMAL(12,2) NOT NULL COMMENT 'loan_amount * (interest_rate / 100)',
  `net_amount_released` DECIMAL(12,2) NOT NULL COMMENT 'loan_amount - interest_amount',
  `accumulated_amount` DECIMAL(12,2) NOT NULL DEFAULT '0.00' COMMENT 'Total principal paid back so far',
  `months_to_pay` INT NOT NULL COMMENT 'Loan duration in months',
  `monthly_payment` DECIMAL(12,2) NOT NULL COMMENT 'Monthly amortization (loan_amount / months_to_pay)',
  `start_date` DATE NOT NULL COMMENT 'First deduction date',
  `end_date` DATE NULL DEFAULT NULL COMMENT 'Optional explicit maturity date',
  `status` ENUM('ACTIVE','PAID','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  `last_paid_cutoff_id` VARCHAR(255) NULL DEFAULT NULL COMMENT 'Payroll Ref No for idempotency check',
  `created_by` INT NULL DEFAULT NULL,
  `created_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_by` INT NULL DEFAULT NULL,
  `updated_date` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`loan_id`) USING BTREE,
  INDEX `idx_loan_user` (`user_id`) USING BTREE,
  INDEX `idx_loan_user_type` (`user_id`, `loan_type`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

### 2.4. `employee_loan_payment`
Stores payments made directly to a loan outside the automatic payroll run (e.g. over-the-counter payments or onboarded previous payments).

```sql
CREATE TABLE `employee_loan_payment` (
  `payment_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `loan_id` BIGINT UNSIGNED NOT NULL COMMENT 'FK to employee_loan.loan_id',
  `user_id` INT NOT NULL COMMENT 'FK to user.user_id',
  `payment_date` DATE NOT NULL,
  `period_month` DATE NOT NULL COMMENT 'Applicable month (e.g. 2026-01-01)',
  `amount_paid` DECIMAL(12,2) NOT NULL,
  `reference_no` VARCHAR(100) NULL DEFAULT NULL COMMENT 'OR No. or bank reference',
  `remarks` VARCHAR(255) NULL DEFAULT NULL,
  `posted_by` INT NULL DEFAULT NULL,
  `posted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`payment_id`) USING BTREE,
  INDEX `idx_loan_payment_loan` (`loan_id`) USING BTREE,
  INDEX `idx_loan_payment_user_period` (`user_id`, `period_month`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

### 2.5. `payroll_run_employee` (Payroll Lines)
During every payroll run, deductions for savings and loans are stored both in top-level summary columns and itemized in `breakdown_json`.

Relevant columns:
- `coop_savings`: Decimal deduction amount for cooperative savings in this cutoff.
- `loan_coop`: Decimal deduction amount for cooperative loan amortization in this cutoff.
- `coop_loan`: Mirrored column for UI/API compatibility.
- `breakdown_json.deductions.coop_savings_items`: Itemized breakdown including `membership_id`, `monthly_amount`, and cutoff split.
- `breakdown_json.deductions.employee_loan_items`: Itemized loan breakdown with `loan_id` and deduction amount.

---

## 3. Mathematical Formulas

### 3.1. Cooperative Savings Deduction Rule
Philippine payroll operates predominantly on a semi-monthly (2 cutoffs per month) basis:

$$\text{Cutoff Deduction} = \frac{\text{monthly\_amount}}{2}$$

*Example*: If an employee has a `monthly_amount = 1,000.00`:
- **1st Cutoff**: ₱500.00
- **2nd Cutoff**: ₱500.00

### 3.2. Cooperative Loan Interest & Amortization Rule
Under the system standard, COOP loans charge an advance interest of **3.00%**:

$$\text{Interest Amount} = \text{round}_2(\text{loan\_amount} \times 0.03)$$

$$\text{Net Amount Released} = \text{loan\_amount} - \text{Interest Amount}$$

$$\text{Monthly Amortization} = \text{round}_2\left(\frac{\text{loan\_amount}}{\text{months\_to\_pay}}\right)$$

$$\text{Cutoff Amortization} = \text{round}_2\left(\frac{\text{Monthly Amortization}}{2}\right)$$

*Example*: A member borrows ₱10,000 for 5 months:
1. **Loan Principal**: ₱10,000.00
2. **Interest (3%)**: ₱300.00
3. **Net Cash Released to Employee**: ₱9,700.00
4. **Monthly Amortization**: ₱2,000.00 / month
5. **Per-Cutoff Deduction**: ₱1,000.00 / cutoff

---

## 4. How to Register & Manage Memberships

### 4.1. Membership ID Conventions
The system generates membership IDs using the following standard pattern:

$$\text{COOP-YYYYMMDD-xxxxx}$$

Where:
- `YYYYMMDD`: Current date (e.g. `20261126`)
- `xxxxx`: 5-digit random integer (e.g. `48291`)
- *Example*: `COOP-20261126-48291`

### 4.2. Creating a Savings Membership (SQL)

```sql
INSERT INTO coop_savings_membership (
  user_id,
  membership_id,
  monthly_amount,
  total_collection,
  total_months,
  start_date,
  end_date,
  is_active,
  created_by,
  created_date
) VALUES (
  142,                       -- employee user_id
  'COOP-20261126-48291',     -- formatted membership_id
  1000.00,                   -- monthly savings amount
  0.00,                      -- initial collection
  0,                         -- initial months
  '2026-12-01',              -- start_date of deduction
  NULL,                      -- ongoing (NULL end_date)
  1,                         -- is_active = 1
  1,                         -- created_by admin user_id
  NOW()
);
```

### 4.3. Creating a Savings Membership (REST API / Directus)

**Endpoint**: `POST /api/coop` (or Directus `POST /items/coop_savings_membership`)

```json
{
  "user_id": 142,
  "membership_id": "COOP-20261126-48291",
  "monthly_amount": 1000.00,
  "total_collection": 0.00,
  "total_months": 0,
  "start_date": "2026-12-01",
  "end_date": null,
  "is_active": 1,
  "created_by": 1
}
```

---

## 5. How to Issue a Cooperative Loan

### 5.1. Creating a Coop Loan (SQL)

```sql
INSERT INTO employee_loan (
  user_id,
  loan_type,
  loan_amount,
  interest_rate,
  interest_amount,
  net_amount_released,
  accumulated_amount,
  months_to_pay,
  monthly_payment,
  start_date,
  end_date,
  status,
  created_by,
  created_date
) VALUES (
  142,                       -- employee user_id
  'COOP',                    -- loan_type must be 'COOP'
  10000.00,                  -- loan principal
  3.00,                      -- 3% interest rate
  300.00,                    -- 10,000 * 0.03
  9700.00,                   -- 10,000 - 300
  0.00,                      -- accumulated payments so far
  5,                         -- 5 months to pay
  2000.00,                   -- 10,000 / 5
  '2026-12-01',              -- start_date
  NULL,                      -- auto-calculated or NULL
  'ACTIVE',                  -- status
  1,                         -- created_by admin
  NOW()
);
```

### 5.2. Creating a Coop Loan (REST API / Directus)

**Endpoint**: `POST /api/coop` (or Directus `POST /items/employee_loan`)

```json
{
  "user_id": 142,
  "loan_type": "COOP",
  "loan_amount": 10000.00,
  "interest_rate": 3.00,
  "interest_amount": 300.00,
  "net_amount_released": 9700.00,
  "accumulated_amount": 0.00,
  "months_to_pay": 5,
  "monthly_payment": 2000.00,
  "start_date": "2026-12-01",
  "end_date": null,
  "status": "ACTIVE",
  "created_by": 1
}
```

---

## 6. How Payroll Deductions & Payments Are Processed

The automated lifecycle of cooperative deductions occurs across three stages:

### Phase 1: Workspace Loading (`payrollRunService.ts`)
1. During payroll calculation, active savings memberships are queried:
   ```sql
   SELECT * FROM coop_savings_membership 
   WHERE user_id IN (...) AND is_active = 1;
   ```
2. Active employee loans are queried:
   ```sql
   SELECT * FROM employee_loan 
   WHERE user_id IN (...) AND status = 'ACTIVE';
   ```

### Phase 2: Computation Engine (`compute.ts`)
1. **Savings**: If `cutoff_start` and `cutoff_end` fall within `[start_date, end_date]`, the engine deducts:
   $$\text{coop\_savings} = \frac{\text{monthly\_amount}}{2}$$
2. **Loan**: If `loan_type = 'COOP'`, the engine deducts:
   $$\text{cutoff\_payment} = \min\left(\frac{\text{monthly\_payment}}{2}, \text{loan\_amount} - \text{accumulated\_amount}\right)$$
   This ensures the loan is never over-deducted beyond its total principal.

### Phase 3: Posting & Automatic Balance Accumulation
When the authorized manager confirms and clicks **Post Payroll**:
1. **Accumulating Coop Savings** (`updateCoopSavingsAccumulations`):
   - The system sums all `coop_savings_items` from `payroll_run_employee`.
   - For each membership, it checks idempotency against `last_paid_cutoff_id`. If not yet processed:
     ```sql
     UPDATE coop_savings_membership
     SET total_collection = total_collection + ?,
         total_months = total_months + 1,
         last_paid_cutoff_id = ?
     WHERE id = ?;
     ```
2. **Accumulating Coop Loans** (`updateEmployeeLoanAccumulations`):
   - The system sums all `employee_loan_items` of type `'COOP'`.
   - For each loan, it increments `accumulated_amount`:
     ```sql
     UPDATE employee_loan
     SET accumulated_amount = accumulated_amount + ?,
         status = CASE WHEN accumulated_amount >= loan_amount THEN 'PAID' ELSE 'ACTIVE' END,
         last_paid_cutoff_id = ?
     WHERE loan_id = ?;
     ```
   - If the accumulated payments reach or exceed the loan amount, `status` is automatically transitioned from `'ACTIVE'` to `'PAID'`.

---

## 7. Manual & Over-The-Counter Payments

When an employee makes a cash payment at the office or onboards previous payments:

### 7.1. Manual Loan Payment (`employee_loan_payment`)
To log a payment and update the balance immediately:

```sql
-- Step 1: Insert payment record
INSERT INTO employee_loan_payment (
  loan_id,
  user_id,
  payment_date,
  period_month,
  amount_paid,
  reference_no,
  remarks,
  posted_by,
  posted_at
) VALUES (
  15,                        -- loan_id
  142,                       -- user_id
  '2026-11-26',              -- payment_date
  '2026-11-01',              -- period_month
  1000.00,                   -- amount_paid
  'OR-884920',               -- receipt or reference
  'Over-the-counter payment',
  1,                         -- cashier user_id
  NOW()
);

-- Step 2: Update accumulated_amount on the loan
UPDATE employee_loan
SET accumulated_amount = accumulated_amount + 1000.00,
    status = CASE WHEN accumulated_amount >= loan_amount THEN 'PAID' ELSE status END,
    updated_date = NOW()
WHERE loan_id = 15;
```

### 7.2. Manual Savings Deposit (`coop_savings_contribution`)
To record a voluntary additional deposit to savings:

```sql
-- Step 1: Insert contribution record
INSERT INTO coop_savings_contribution (
  membership_id,
  user_id,
  period_month,
  amount,
  reference_no,
  remarks,
  posted_by,
  posted_at
) VALUES (
  8,                         -- membership table id
  142,                       -- user_id
  '2026-11-01',              -- period_month
  500.00,                    -- deposit amount
  'DEP-99381',               -- bank or receipt ref
  'Voluntary special deposit',
  1,
  NOW()
);

-- Step 2: Update total_collection on the membership
UPDATE coop_savings_membership
SET total_collection = total_collection + 500.00,
    updated_date = NOW()
WHERE id = 8;
```

---

## 8. Summary Checklist for Developers & Admins

- [x] **Savings Membership Table**: `coop_savings_membership`
- [x] **Savings Manual Deposits Table**: `coop_savings_contribution`
- [x] **Coop Loans Table**: `employee_loan` (`loan_type = 'COOP'`)
- [x] **Loan Payments Table**: `employee_loan_payment`
- [x] **Payroll Deduction Storage**: `payroll_run_employee.coop_savings` & `payroll_run_employee.loan_coop`
- [x] **Standard Coop Loan Interest**: 3.00% deducted from loan proceeds
- [x] **Cutoff Deduction Rule**: Standard 50/50 split per semi-monthly cutoff
- [x] **Automatic Idempotency**: Stamped via `last_paid_cutoff_id` to prevent double-charging on re-posting
