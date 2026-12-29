# ShopHub — User Guide

## Table of Contents

- [1. Introduction](#1-introduction)
- [2. Getting Started](#2-getting-started)
- [3. Shopping as a Guest](#3-shopping-as-a-guest)
- [4. Customer Account](#4-customer-account)
- [5. Shopping as a Customer](#5-shopping-as-a-customer)
- [6. Managing Your Orders](#6-managing-your-orders)
- [7. Administrator Guide](#7-administrator-guide)
  - [7.1 Accessing the Administration Area](#71-accessing-the-administration-area)
  - [7.2 Understanding the Administrator Dashboard](#72-understanding-the-administrator-dashboard)
  - [7.3 Managing Categories](#73-managing-categories)
  - [7.4 Managing Products](#74-managing-products)
  - [7.5 Managing Inventory](#75-managing-inventory)
  - [7.6 Managing Users](#76-managing-users)
  - [7.7 Managing Orders](#77-managing-orders)
  - [7.8 Understanding Administrative Restrictions](#78-understanding-administrative-restrictions)
- [8. Common Problems and Solutions](#8-common-problems-and-solutions)
- [9. Frequently Asked Questions](#9-frequently-asked-questions-faq)
- [10. Glossary](#10-glossary)

## 1. Introduction

### What is ShopHub?

ShopHub is a web-based ecommerce application. You can browse a product catalog, place an order, create a customer account, and manage orders. Authorized administrators can manage catalog information, stock, users, and orders.

ShopHub is also a training System Under Test. Its ecommerce and payment behavior is simulated. A ShopHub order does not create a commercial purchase, charge a bank card, arrange real delivery, or create a real return or refund.

### What can you do with ShopHub?

Depending on your role, you can:

- browse products and categories;
- search, filter, and sort products;
- add products to a shopping cart and change quantities;
- complete checkout as a guest or customer;
- create and manage a customer account;
- review customer order history and order details when allowed; or
- manage catalog records, inventory, users, and orders as an administrator.

### Who is this guide for?

This guide is for people using an already available ShopHub site. It assumes no previous knowledge of ShopHub, programming, databases, web services, or test automation.

## 2. Getting Started

### Accessing an available instance

Open the ShopHub web address provided by the person who made the site available. This guide does not explain how to install or start the server. Those operational procedures belong in the [ShopHub Operations Guide](ShopHub_Operations_Guide.md).

### What you see first

The home page displays **Welcome to ShopHub**, a short description of the catalog, and a **Shop Now** button. The page also contains promotional cards such as **Free Shipping**, **Secure Payments**, and **Easy Returns**. These are interface messages; ShopHub does not make real commercial delivery, payment, or return transactions.

Use **Shop Now** or **Browse Products** to open the product catalog.

### Main navigation

The header contains:

- **ShopHub**, which returns to the home page;
- **Products**, which opens the catalog;
- **Login** and **Register** when you are a guest;
- **My Account** and **Logout** when you are a signed-in customer;
- **Admin** and **Logout** when you are a signed-in administrator; and
- the shopping-cart button, which opens **Shopping Cart**.

### User roles

| Role | What it means in the interface |
|---|---|
| Guest | You are not signed in. You can browse, use your guest cart, and check out without an account when the cart is available. |
| Customer | You have a customer account and are signed in. You can use your account, saved cart, checkout, and order history. |
| Administrator | You are signed in with administrator access. You can use the administration area. Customer account pages are not available to administrator users. |

Browsing is available without an account. Registration, login, the customer account, and customer order history require the corresponding account state. The administration area requires an authorized administrator account.

## 3. Shopping as a Guest

### Browsing products and categories

1. Select **Products** in the header, or select **Shop Now** on the home page.
2. Review the product cards. Each card can show an image, product name, description, rating, review count, price, and an **Out of Stock** badge when applicable.
3. Use **All Categories** to choose a category. The catalog updates to show products in that category.
4. Use **Search products...** to enter a product search term.
5. To limit prices, enter values in **Min price** and **Max price**.
6. Use **All Availability**, **In Stock**, or **Out of Stock** to filter by availability.
7. Use the sorting control to choose **Name (A-Z)**, **Name (Z-A)**, **Price (Low to High)**, **Price (High to Low)**, or **Rating**.

The catalog returns to its first page when you change a search or filter value. If no matching product exists, the page shows **No products found**.

### Viewing product details

1. Find a product card in **Products**.
2. Select **View Details**.
3. Review the product name, description, image, rating, reviews, price, availability, and the available cart action.
4. Use the page navigation or **Back to Products** when you want to return to the catalog.

An out-of-stock product cannot be added to the cart. A product may also become unavailable between viewing it and adding it; if that happens, follow the message shown by the application and review the product again.

### Adding a product to a guest cart

1. From a product card or product details page, select **Add to Cart** when the product is available.
2. Open the cart with the shopping-cart button in the header.

The cart is associated with your guest cart. Keep using the same browser session when you want to continue with it.

### Reviewing and changing the cart

1. Open **Shopping Cart**.
2. Review each product, quantity, availability information, and any item issue shown below the product.
3. Select the plus or minus quantity control to increase or decrease an item quantity.
4. You can also enter a quantity directly in the quantity field. Enter a whole number from `0` through the displayed maximum. If you enter `0`, ShopHub removes that product from the cart. To remove a product deliberately, use the trash icon; this is clearer than entering zero.
5. Select the trash icon for an item to remove it.
6. Select **Clear Cart** to remove all items.
7. Select **Continue Shopping** to return to **Products**.

The **Order Summary** shows **Subtotal**, **Shipping**, **Tax**, and **Total** when the current cart summary is available. Select **Proceed to Checkout** only when the cart is ready and contains an item.

### Guest checkout

Before starting, make sure the cart has been confirmed and contains an available product.

1. In **Shopping Cart**, select **Proceed to Checkout**.
2. In **Personal Information**, complete **First Name**, **Last Name**, **Email**, and **Phone**.
3. In **Shipping Address**, complete **Address**, **City**, **State**, and **ZIP Code**.
4. In **Payment Information**, choose **Approved** or **Rejected** under **Payment scenario**.
5. Review **Order Summary**.
6. Select **Place Order**.

The form checks required fields and formats before submitting. For example, the phone number must contain 10 digits and the ZIP Code must contain 5 digits. Correct the field marked with an error and submit again.

The payment choice is simulated. **Approved** produces the successful simulated outcome when the rest of the order is valid. **Rejected** produces a simulated payment failure; it does not contact a payment provider.

Example demonstration checkout (all values are fictitious):

| Field | Example value |
|---|---|
| First Name | Maya |
| Last Name | Rivera |
| Email | maya.rivera@example.com |
| Phone | 2125550147 |
| Address | 100 Example Street |
| City | New York |
| State | NY |
| ZIP Code | 10001 |
| Payment scenario | Approved |

This example uses a 10-digit phone number and a 5-digit ZIP Code. It represents a successful simulated checkout only when the cart, product availability, prices, and checkout confirmation are also valid.

### Accessing the resulting guest order

After checkout, ShopHub opens the order confirmation page. Keep that page available while you review the order. It shows the order number, order status, payment result, payment reference, total, and creation time. A guest does not receive the customer **My Account** order-history area.

## 4. Customer Account

### Creating an account

1. Select **Register** in the header, or select **Create an account** from the sign-in page.
2. Complete **First Name**, **Last Name**, **Email**, and **Password**.
3. Select **Create account**.
4. When the account is created, select **Continue to Login**.
5. Enter the same email and password on the sign-in page and select **Sign in**.

ShopHub shows **Account created** after successful registration. An already signed-in user must select **Logout** before creating another account. A duplicate email or invalid field value is rejected; correct the displayed error and try again.

Example demonstration values (not real credentials):

| Field | Example value |
|---|---|
| First Name | Maya |
| Last Name | Rivera |
| Email | maya.rivera@example.com |
| Password | `DemoPassword123!` |

The example password has 16 characters and meets the implemented minimum of 15 characters. Use only fictitious data in a demonstration.

### Signing in and out

1. Select **Login**.
2. Enter **Email** and **Password**.
3. Select **Sign in**.
4. When you are finished, select **Logout** in the header.

When login succeeds, the header shows your name and **My Account**. If login is rejected, check the email and password and try again. If the application cannot confirm the current session, use **Try again** or **Retry recovery** when that action is shown.

### Guest cart and account cart

When you register or sign in while a guest cart exists, ShopHub checks whether the guest products can be merged into the account cart. If there is a quantity conflict, the cart page shows **Products waiting to be merged** and explains that the products are not yet part of the confirmed account cart.

1. Review each pending product and its quantity.
2. Use the quantity controls or the trash icon to reduce, remove, or resolve the pending item.
3. Select **Remove all pending products** to discard all pending guest-cart products.
4. Select **Retry merge** after resolving the quantities.
5. If the pending merge cannot be read, select **Try Again** to reload it.

Checkout remains unavailable while a pending merge must be confirmed. Do not leave the cart page until the merge has succeeded or you have intentionally removed the pending products.

### Using My Account

1. Select **My Account** in the header.
2. Review your displayed **Name** and **Email**.
3. Select **Edit Profile** to edit **First Name**, **Last Name**, or **Email**.
4. Select **Save Changes** to submit the update, or **Cancel** to leave the values unchanged.

ShopHub validates the name and email fields. An email already used by another account is rejected with **An account with this email already exists.** If ShopHub is still updating your account information, wait for the displayed result or select the button **Retry identity synchronization** when available.

## 5. Shopping as a Customer

### Using the customer cart

Use the same catalog and cart procedures described in [Shopping as a Guest](#3-shopping-as-a-guest). After signing in, the cart belongs to your customer account and is persisted by ShopHub. You can return later in the same available instance and review the account cart after signing in again.

The cart page remains the place to review quantities, item issues, **Subtotal**, **Shipping**, **Tax**, and **Total**. If ShopHub reports that the cart changed elsewhere, select **Refresh Cart** before trying another change.

### Completing a customer checkout

1. Open **Shopping Cart** and select **Proceed to Checkout**.
2. Complete the personal and shipping fields described in [Guest checkout](#guest-checkout).
3. Choose **Approved** or **Rejected** under **Payment scenario**.
4. Check the displayed **Order Summary**.
5. Select **Place Order**.

Do not enter real card numbers or other financial information. The interface presents a payment scenario selector; it does not collect or process a real payment card.

For an approved result, ShopHub redirects to order confirmation and refreshes the cart. For a rejected result, the order shows a simulated payment failure. If the order result cannot be confirmed, the page shows **Retry Order Request**. Use that button to resolve the same checkout attempt instead of starting a second order from scratch.

## 6. Managing Your Orders

### Order confirmation and details

After checkout, the confirmation page shows:

- **Your Order Number**;
- **Order Status**;
- **Payment Result**;
- **Payment Reference**;
- **Order Total**; and
- **Created**.

Select **Continue Shopping** to return to the catalog or **Back to Cart** when that action is shown.

### Customer order history

1. Sign in as a customer.
2. Select **My Account**.
3. Scroll to **Order History**.
4. Select **View Details** for an order.
5. Use **Previous** and **Next** when more than one page of orders exists.

The order detail page shows the order ID, order number, date, status, items, totals, and shipping information. It also shows **Cancel Order** only when the order is in the confirmed state that allows cancellation.

### Cancelling an allowed customer order

1. Open the order from **Order History**.
2. Select **Cancel Order**.
3. Read the **Cancel Order?** confirmation dialog.
4. Select **Confirm Cancellation** to continue, or **Keep Order** to close the dialog.

After a successful cancellation, ShopHub displays **Order cancelled successfully.** Cancellation is rejected when the order is not allowed in the current status. If the result is uncertain, select **Refresh Order Status** before attempting another action.

### Order statuses exposed by ShopHub

The interface exposes these order statuses:

| Status | Meaning in the interface |
|---|---|
| `CONFIRMED` | The order and simulated payment were accepted. |
| `PAYMENT_FAILED` | The simulated payment was rejected. |
| `COMPLETED` | The order was completed by an authorized administrator. |
| `CANCELLED` | The order was cancelled through an allowed operation. |

ShopHub does not provide shipment tracking, returns, or refunds in this guide because those capabilities are not exposed by the current interface.

## 7. Administrator Guide

The administration area is for authorized administrator accounts only. Never share administrator credentials, passwords, or security keys.

### 7.1 Accessing the Administration Area

1. Sign in with an account that has administrator access.
2. Select **Admin** in the header.
3. If prompted while the session is being checked, wait for the result or select **Try again**.

The administration shell displays **ShopHub Admin**, your name and email, **Logout**, **Back to Store**, and the administration navigation. A guest is redirected to **Login**. A customer sees **Admin access is unavailable** and cannot use the administration pages.

### 7.2 Understanding the Administrator Dashboard

The **Overview** page contains clickable indicators for:

- **Active Products**;
- **Active Categories**;
- **Out-of-Stock Active Products**;
- **Active Users**;
- **Confirmed Orders**;
- **Payment Failed Orders**;
- **Completed Orders**; and
- **Cancelled Orders**.

Select an indicator to open its filtered management page. The count may show **Loading...** or a request failure while the information is being obtained.

### 7.3 Managing Categories

> **Before you act:** **Archive** changes a category from active to archived, while **Delete** sends a delete request for the category. The current interface provides no unarchive or restore action. A category action can also be blocked by the category's current state or dependencies. Review the confirmation dialog carefully before continuing.

1. Select **Categories** in the administration navigation.
2. Use the visibility selector **Active**, **Archived**, or **All**.
3. Use the sort selector **Name** or **Name descending**.
4. Select **Create Category** to open the creation dialog.
5. Enter the category **Name** and select **Save**. Select **Cancel** to close the dialog without saving.
6. For an existing category, select **Edit**, change **Name**, and select **Save**.
7. Select **Archive** or **Delete** only after reviewing the confirmation dialog, then confirm the same action. Archived categories remain visible when the visibility filter includes **Archived** or **All**; the interface does not provide a restore action. Deleted categories are removed through the delete operation, and this guide does not claim that the UI can recover them.

ShopHub displays success messages such as **Category created successfully.**, **Category updated successfully.**, **Category archived successfully.**, or **Category deleted successfully.** The server may reject an action because you do not have permission, the values are invalid, the category has dependencies, or its current state does not allow the action.

### 7.4 Managing Products

> **Before you act:** **Archive** removes a product from the active catalog view but keeps it distinguishable as archived in the administrator filters. **Delete** sends a delete request for the product. The current interface provides no unarchive or restore action for either action, so confirm the product and action carefully.

1. Select **Products** in the administration navigation.
2. Use **Search**, **All categories**, **Min price**, **Max price**, **All availability**, **Active**, **Archived**, and the sort selector to narrow the list.
3. Select **Apply Filters**.
4. Select **Create Product** to open the product form, or select **Edit** for an existing product.
5. Complete **Name**, **Description**, **Price (USD)**, **Category**, and **Image URL**. You may also enter **Rating** and **Reviews Count**.
6. For a new product, select **Create Product**. For an existing product, select **Save Changes**. Select **Cancel** to return to the product list.
7. To archive or delete a listed product, select **Archive** or **Delete**, read the confirmation dialog, and confirm the action. An archived product can be viewed with the **Archived** or **All** visibility filter; no restore action is shown. Deleted products are removed through the delete operation, and no UI recovery action is documented here.

The form requires a valid product name, description, price, category, and image URL. Invalid values produce **Enter valid product values.** or **Name, description, and category are required.** If another administrator changed the product first, review the current values and submit the preserved draft again.

Example demonstration product:

| Field | Example value |
|---|---|
| Name | Demo Desk Lamp |
| Description | A fictional adjustable desk lamp for demonstration purposes. |
| Price (USD) | 29.99 |
| Category | Electronics |
| Image URL | `https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&h=500&fit=crop` |
| Rating | 4.5 |
| Reviews Count | 12 |

For this example, the **Electronics** category must already exist and be available in the **Category** selector. The image URL follows the format accepted by the form, and the price is greater than zero. Creating the product does not automatically give it stock; use **Inventory** separately if stock is needed.

### 7.5 Managing Inventory

1. Select **Inventory** in the administration navigation.
2. Use **Search**, **All categories**, **All availability**, **All**, and the sort selector to filter the inventory list.
3. Select **Apply Filters**.
4. Review **Stock Quantity**, **Availability**, **Returnable Quantity**, **Maximum Allowed Stock**, and **Version**.
5. Select **Edit Stock** for a product.
6. Review the current values in the **Edit Stock** dialog.
7. Enter a whole number in **New stock quantity** between zero and the displayed maximum.
8. Select **Save**, or select **Cancel** to close the dialog.

ShopHub shows **Inventory updated successfully.** after a successful update. If the inventory was changed at the same time by another administrator, the dialog reloads current values and asks you to review them and explicitly save again. Do not assume that a failed update changed the stock.

Example demonstration stock update:

| Field | Example value |
|---|---|
| Current stock shown in **Edit Stock** | 20 |
| New stock quantity | 25 |
| Expected result | **Inventory updated successfully.** and the list shows 25 |

These numbers are illustrative. The real maximum is the **Maximum Allowed Stock** shown for the selected product, and the current quantity may be different.

### 7.6 Managing Users

> **Before you act:** Changing a role changes what the account is allowed to access. **Deactivate User** makes the account inactive and prevents sign-in, but the user record remains available. The interface does not provide a reactivation action. ShopHub can reject a role or deactivation change if it would remove the last active administrator.

1. Select **Users** in the administration navigation.
2. Enter a value in **Search**, choose **All roles** or a role, choose **All statuses** or a status, and choose a sort option.
3. Select **Apply Filters**.
4. Select **View details** for a user.
5. In **User details**, edit **First name**, **Last name**, or **Email** and select **Save Profile** when appropriate.
6. To change a role, choose **Customer** or **Admin** in **Role**, select **Change Role**, and confirm the action.
7. To deactivate an active account, select **Deactivate User** and confirm **Deactivate**.

Deactivation makes the account inactive and prevents sign-in; it does not delete the user record. ShopHub protects the administrator account state, so an operation can be rejected when it would leave the system without an active administrator.

### 7.7 Managing Orders

> **Before you act:** Cancelling an order changes its status and applies the order's defined inventory and payment adjustments. The action is available only for an order state that allows cancellation. Review the confirmation dialog; the current interface does not provide an order restoration action.

1. Select **Orders** in the administration navigation.
2. Filter by **User ID**, **All statuses**, **Created from**, and **Created to**.
3. Choose **Newest** or **Oldest** and select **Apply Filters**.
4. Select **View details** for an order.
5. Review **Order Status**, customer information, shipping information, items, totals, and payment information.
6. When the order allows the action, select **Cancel Order** or **Complete Order**.
7. Read the confirmation dialog and confirm the selected action.

The order details page exposes payment status, payment reference, payment result, amount, processed time, and—when present—a rejection code or voided time. If the order changed before your action, select **Reload Order** and review it again.

### 7.8 Understanding Administrative Restrictions

- Only an authorized administrator can use the administration pages.
- Disabled actions cannot be completed from the current UI state.
- Archive, delete, role, deactivation, inventory, cancellation, and completion actions require confirmation where the interface provides a confirmation dialog.
- An operation can fail because the record changed, the current state does not allow the action, you do not have permission, or the supplied values are invalid.
- Do not bypass these restrictions by changing browser data or editing the database. Use the displayed recovery action, reload the affected page, or return to the relevant list.

## 8. Common Problems and Solutions

| Problem | Possible reason | What to do |
|---|---|---|
| Registration or login is rejected | A field is invalid, the credentials are incorrect, or the email is already used. | Correct the displayed fields. For an existing account, use **Login** instead of **Register**. |
| The application says authentication is unavailable | ShopHub could not confirm the current session. | Select **Try again** or **Retry recovery** when shown. |
| A product is unavailable | The product is out of stock or its availability changed. | Return to **Products**, check availability, and choose another available quantity or product. |
| The cart changed elsewhere | The saved cart version is no longer current. | Select **Refresh Cart**, review the current quantities, and try again. |
| A pending cart merge blocks checkout | Guest-cart products still require a merge decision. | Resolve the products under **Products waiting to be merged**, then select **Retry merge** or remove the pending products. |
| Checkout is rejected | Required information, cart eligibility, stock, or the selected payment scenario is not accepted. | Return to **Shopping Cart**, correct the displayed information, and try again. |
| The simulated payment fails | **Rejected** was selected under **Payment scenario**. | Choose **Approved** for a successful simulation, or keep the rejection when testing that outcome. |
| The order result cannot be confirmed | The request result was interrupted or temporarily unavailable. | Select **Retry Order Request** and use the same checkout attempt. |
| An order cannot be cancelled | The order is not in a state that allows cancellation, or the cancellation result is uncertain. | Review the order status. If shown, select **Refresh Order Status** before trying again. |
| Access is denied in Administration | The current account is not an administrator, or the session could not be verified. | Sign in with an authorized administrator account and use **Try again** if offered. |
| An administrative action is rejected | The record changed, values are invalid, or the action is not allowed in the current state. | Reload the record, review the current values, and repeat the action only when it is enabled. |
| The application is temporarily unavailable | A service request could not be completed. | Use the page's **Try again**, **Refresh Cart**, **Reload Order**, or similar retry action. If no retry is available, return to the relevant page later. |

## 9. Frequently Asked Questions (FAQ)

### Do I need an account to shop?

No. You can browse, use a guest cart, and check out without an account when the cart is available. An account provides **My Account**, a saved customer cart, profile management, and order history.

### Are payments real?

No. Payment is simulated. The **Approved** and **Rejected** choices demonstrate application outcomes and do not charge money or contact a payment provider. Do not use real financial information.

### What happens to my cart when I log in?

ShopHub attempts to merge guest-cart products into the customer cart when they can be merged. If there is a conflict, the cart displays **Products waiting to be merged** and provides quantity, removal, and retry controls.

### Can I cancel an order?

A customer can cancel an order only when **Cancel Order** is available for its current status. An administrator can also cancel an allowed order from the administration order details page.

### Why is a product unavailable?

The product may be out of stock or its availability may have changed. The catalog marks unavailable products with **Out of Stock**, and cart or checkout validation can reject a quantity that exceeds available stock.

### What is the difference between a customer and an administrator?

A customer shops with an account and can view their own account and orders. An administrator has additional access to catalog, inventory, user, and order management. Administrator access is not available to a customer through the customer account page.

### Does ShopHub remember my data?

Customer carts, accounts, and orders are stored by the ShopHub site. Your ability to see them depends on using the same site and signing in with the same account. A guest cart is tied to your browser session.

### Can ShopHub be returned to its initial state?

Yes, an authorized procedure to reset ShopHub to its initial state exists. It is not a shopping-page action and is not performed from this guide. See the [ShopHub Operations Guide](ShopHub_Operations_Guide.md); do not attempt to restore data through the user interface or by editing the database.

## 10. Glossary

| Term | Simple explanation |
|---|---|
| Guest | A person using ShopHub without signing in. |
| Customer | A person with a ShopHub account who signs in to shop and manage their own account and orders. |
| Administrator | An authorized user who can manage ShopHub data from the administration area. |
| Product Catalog | The collection of products shown in **Products**, including search, filters, prices, and availability. |
| Shopping Cart | The list of products and quantities selected before checkout. |
| Checkout | The step where you provide personal and shipping information, choose a simulated payment outcome, and place an order. |
| Inventory | The stock quantity available for a product. |
| Order Status | The current state shown for an order, such as `CONFIRMED`, `PAYMENT_FAILED`, `COMPLETED`, or `CANCELLED`. |
| Simulated Payment | A ShopHub demonstration outcome selected as **Approved** or **Rejected**; it is not a real payment. |
| Session | The sign-in state ShopHub uses to recognize a signed-in user. |
| Archived Product | A product removed from the normal active catalog view by an administrator. |
| Baseline Data | The approved clean starting data used by an authorized operational restoration procedure. |
