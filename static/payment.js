
"use strict";

const $ = (id) => document.getElementById(id);

let cardValidated = false;
let discountPercent = 0;
let cartTotal = 0;
let cartLoaded = false;

const money = value =>
    "$" + Number(value).toFixed(2);


async function apiGet(url) {
    const response = await fetch(url, {
        method: "GET",
        credentials: "same-origin",
        headers: {
            "Accept": "application/json"
        }
    });

    return parseResponse(response);
}


async function apiPost(url, data) {
    const response = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        body: JSON.stringify(data)
    });

    return parseResponse(response);
}


async function parseResponse(response) {
    const text = await response.text();

    let data;

    try {
        data = JSON.parse(text);
    } catch {
        throw new Error(
            `Server returned an invalid response (HTTP ${response.status}).`
        );
    }

    return {
        ok: response.ok,
        status: response.status,
        data
    };
}


function showStatus(id, message, type = "") {
    const element = $(id);

    element.textContent = message;

    element.className = "status-message";

    if (type) {
        element.classList.add(type);
    }
}


function updateTotals() {
    const amountOff =
        cartTotal * discountPercent / 100;

    const finalAmount =
        cartTotal - amountOff;

    $("subtotal").textContent =
        money(cartTotal);

    $("discount-amount").textContent =
        "-" + money(amountOff);

    $("final-total").textContent =
        money(finalAmount);
}


function updateDiscountUI() {
    const percentage =
        Math.max(0, Math.min(discountPercent, 100));

    $("discount").textContent =
        percentage + "%";

    $("progress").style.width =
        percentage + "%";

    const unlocked = percentage >= 50;

    $("checkout-button").disabled =
        !cardValidated || !unlocked || !cartLoaded;

    updateTotals();
}


function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// ---------------- CART ----------------

async function loadCart() {
    try {
        const result = await apiGet("/api/cart");

        if (!result.ok) {
            throw new Error("Could not retrieve your cart.");
        }

        const cart = result.data;

        if (!cart.items || cart.items.length === 0) {
            window.location.href = "/";
            return;
        }

        cartTotal = Number(cart.total);
        cartLoaded = true;

        $("order-items").innerHTML =
            cart.items.map(item => `
                <div class="order-item">
                    <div>
                        <strong>${escapeHTML(item.name)}</strong>
                        <span>Quantity: ${Number(item.quantity)}</span>
                    </div>

                    <strong>${money(item.subtotal)}</strong>
                </div>
            `).join("");

        updateTotals();

        await loadServerStatus();

    } catch (error) {
        $("order-items").textContent =
            error.message;

        console.error("Cart error:", error);
    }
}


// ---------------- SERVER STATUS ----------------

async function loadServerStatus() {
    try {
        const result = await apiGet("/api/status");

        if (!result.ok) {
            return;
        }

        const status = result.data;

        if (status.card_validated) {
            cardValidated = true;
            discountPercent = Number(status.discount || 0);

            $("card-success").style.display = "block";

            $("apply-button").disabled = false;

            //showStatus(
            //    "card-message",
            //    "Card validation restored.",
            //    "success"
            //);

            updateDiscountUI();
        }

    } catch (error) {
        console.error("Status error:", error);
    }
}


// ---------------- CARD VALIDATION ----------------

$("payment-form").addEventListener("submit", async event => {
    event.preventDefault();

    const button = $("validate-button");

    const cardNumber = $("card-number").value;
    const expiry = $("expiry").value;
    const cvv = $("cvv").value;

    button.disabled = true;
    button.textContent = "VALIDATING...";

    // A new card attempt invalidates the previous UI state.
    cardValidated = false;
    discountPercent = 0;

    $("card-success").style.display = "none";
    $("apply-button").disabled = true;

    updateDiscountUI();

    showStatus(
        "card-message",
        "Checking card details..."
    );

    try {
        const result = await apiPost(
            "/api/payment/validate",
            {
                card_number: cardNumber,
                expiry: expiry,
                cvv: cvv
            }
        );

        if (!result.ok) {
            showStatus(
                "card-message",
                result.data.message || "Card validation failed.",
                "error"
            );

            return;
        }

        cardValidated = true;

        $("card-success").style.display = "block";
        $("apply-button").disabled = false;

        showStatus(
            "card-message",
            result.data.message,
            "success"
        );

        await loadServerStatus();

        updateDiscountUI();

    } catch (error) {
        showStatus(
            "card-message",
            error.message,
            "error"
        );

        console.error("Payment validation error:", error);

    } finally {
        button.disabled = false;
        button.textContent = "VALIDATE CARD ↗";
    }
});


// Invalidate card validation when details change.

["card-number", "expiry", "cvv"].forEach(id => {
    $(id).addEventListener("input", () => {
        if (!cardValidated) return;

        cardValidated = false;
        discountPercent = 0;

        $("card-success").style.display = "none";
        $("apply-button").disabled = true;

        showStatus(
            "card-message",
            "Card details changed. Validate again."
        );

        updateDiscountUI();
    });
});


// ---------------- INPUT FORMATTING ----------------

$("card-number").addEventListener("input", event => {
    const digits = event.target.value
        .replace(/\D/g, "")
        .slice(0, 19);

    event.target.value =
        digits.replace(/(.{4})/g, "$1 ").trim();
});


$("expiry").addEventListener("input", event => {
    let value = event.target.value
        .replace(/\D/g, "")
        .slice(0, 4);

    if (value.length > 2) {
        value =
            value.slice(0, 2) + "/" + value.slice(2);
    }

    event.target.value = value;
});


$("cvv").addEventListener("input", event => {
    event.target.value =
        event.target.value.replace(/\D/g, "").slice(0, 4);
});


// ---------------- COUPON ----------------

$("apply-button").addEventListener("click", applyCoupon);

async function applyCoupon() {
    if (!cardValidated) {
        showStatus(
            "coupon-message",
            "Validate your card first.",
            "error"
        );
        return;
    }

    const code = $("coupon").value.trim();

    if (!code) {
        showStatus(
            "coupon-message",
            "Please enter a promotional code.",
            "error"
        );
        return;
    }

    const button = $("apply-button");

    button.disabled = true;
    button.textContent = "APPLYING...";

    showStatus(
        "coupon-message",
        "Applying promotional code..."
    );

    try {
        const result = await apiPost(
            "/api/coupon",
            { code: code }
        );

        if (!result.ok) {
            showStatus(
                "coupon-message",
                result.data.message || "Coupon application failed.",
                "error"
            );

            return;
        }

        const data = result.data;

        discountPercent = Number(data.discount);

        showStatus(
            "coupon-message",
            `${data.message} Current discount: ${discountPercent}%.`,
            "success"
        );

        updateDiscountUI();

    } catch (error) {
        showStatus(
            "coupon-message",
            error.message,
            "error"
        );

        console.error("Coupon error:", error);

    } finally {
        button.disabled = !cardValidated;
        button.textContent = "APPLY";
    }
}


// ---------------- CHECKOUT ----------------

$("checkout-button").addEventListener(
    "click",
    completeCheckout
);


async function completeCheckout() {
    if (!cardValidated || discountPercent < 50) {
        return;
    }

    const button = $("checkout-button");

    button.disabled = true;
    button.textContent = "PROCESSING...";

    $("checkout-message").textContent =
        "Completing your purchase...";

    try {
        const result = await apiPost(
            "/api/checkout",
            {}
        );

        if (!result.ok) {
            $("checkout-message").textContent =
                result.data.message || "Checkout failed.";

            return;
        }

        const data = result.data;

        $("checkout-message").innerHTML = `
            <div class="flag-result">
                <p>SECRET DEAL UNLOCKED</p>

                <h2>Congratulations!</h2>

                <p>Original price:
                    ${money(data.original_price)}
                </p>

                <p>Discount:
                    ${Number(data.discount)}%
                </p>

                <p>Final price:
                    ${money(data.final_price)}
                </p>

                <div class="flag-value">
                    ${escapeHTML(data.flag)}
                </div>
            </div>
        `;

        button.style.display = "none";

        $("card-success").style.display = "none";

        cardValidated = false;

    } catch (error) {
        $("checkout-message").textContent =
            error.message;

        console.error("Checkout error:", error);

    } finally {
        if (button.style.display !== "none") {
            button.disabled = false;
            button.textContent = "COMPLETE PURCHASE ↗";
        }
    }
}


// ---------------- INITIALIZATION ----------------

document.addEventListener("DOMContentLoaded", loadCart);
