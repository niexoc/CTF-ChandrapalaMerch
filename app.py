import os
import sqlite3
import time
import secrets
import re

from flask import (
    Flask, render_template, request,
    jsonify, session, redirect, url_for
)

app = Flask(__name__)

app.secret_key = os.environ.get(
    "SECRET_KEY", "local-ctf-development-key"
)

DATABASE = os.environ.get("DATABASE", "/app/data/store.db")
FLAG = os.environ.get(
    "FLAG", "FLAG{chandrapala_race_condition_master}"
)

PRODUCTS = [
    {
        "id": 1,
        "name": "Chandrapala Hoodie",
        "price": 100,
        "description": "Premium heavyweight cotton hoodie",
        "image": "https://i.imgur.com/Mp9jIpb.jpeg"
    },
    {
        "id": 2,
        "name": "Chandrapala T-Shirt",
        "price": 50,
        "description": "Limited edition graphic tee",
        "image": "https://i.imgur.com/kGyGwFe.jpeg"
    },
    {
        "id": 3,
        "name": "Chandrapala Cap",
        "price": 25,
        "description": "Classic embroidered cap",
        "image": "https://i.imgur.com/CUNVhxn.jpeg"
    }
]


# ---------------- DATABASE ----------------

def db():
    conn = sqlite3.connect(DATABASE, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    os.makedirs(os.path.dirname(DATABASE), exist_ok=True)

    conn = db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS coupon_activations (
            session_id TEXT PRIMARY KEY,
            coupon TEXT NOT NULL,
            activated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS redemptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            coupon TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.commit()
    conn.close()


# ---------------- SESSION ----------------

def get_session_id():
    if "sid" not in session:
        session["sid"] = secrets.token_hex(16)

    return session["sid"]


# ---------------- PRODUCTS ----------------

def find_product(product_id):
    return next(
        (p for p in PRODUCTS if p["id"] == product_id),
        None
    )


# ---------------- CART ----------------

def get_cart():
    return session.get("cart", {})


def cart_details():
    cart = get_cart()

    items = []
    total = 0

    for product_id, quantity in cart.items():

        product = find_product(int(product_id))

        if not product:
            continue

        subtotal = product["price"] * quantity

        total += subtotal

        items.append({
            **product,
            "quantity": quantity,
            "subtotal": subtotal
        })

    return items, total


@app.route("/")
def index():
    get_session_id()

    return render_template(
        "index.html",
        products=PRODUCTS
    )


@app.route("/api/cart", methods=["GET"])
def cart_info():

    items, total = cart_details()

    return jsonify({
        "items": items,
        "total": total,
        "count": sum(i["quantity"] for i in items)
    })


@app.route("/api/cart/add", methods=["POST"])
def add_to_cart():

    data = request.get_json(silent=True) or {}

    try:
        product_id = int(data.get("product_id"))
        quantity = int(data.get("quantity", 1))
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid selection."}), 400

    if not find_product(product_id):
        return jsonify({"error": "Product not found."}), 404

    if quantity < 1 or quantity > 10:
        return jsonify({"error": "Invalid quantity."}), 400

    cart = get_cart()

    key = str(product_id)

    cart[key] = min(
        cart.get(key, 0) + quantity,
        10
    )

    session["cart"] = cart

    return jsonify({
        "success": True,
        "message": "Added to your bag!",
        "cart_count": sum(cart.values())
    })


@app.route("/api/cart/remove", methods=["POST"])
def remove_from_cart():

    data = request.get_json(silent=True) or {}

    key = str(data.get("product_id"))

    cart = get_cart()

    cart.pop(key, None)

    session["cart"] = cart

    return jsonify({"success": True})


# ---------------- PAYMENT PAGE ----------------

@app.route("/payment")
def payment_page():

    items, total = cart_details()

    if not items:
        return redirect(url_for("index"))

    return render_template(
        "payment.html",
        items=items,
        total=total
    )


# ---------------- LUHN VALIDATION ----------------

def luhn_valid(number):

    digits = re.sub(r"\D", "", number)

    if not digits or len(digits) < 12 or len(digits) > 19:
        return False

    total = 0

    reverse_digits = digits[::-1]

    for i, char in enumerate(reverse_digits):

        digit = int(char)

        if i % 2 == 1:

            digit *= 2

            if digit > 9:
                digit -= 9

        total += digit

    return total % 10 == 0


@app.route("/api/payment/validate", methods=["POST"])
def validate_payment():

    data = request.get_json(silent=True) or {}

    # A new validation attempt invalidates previous validation.
    session["card_validated"] = False

    card_number = str(data.get("card_number", ""))
    expiry = str(data.get("expiry", ""))
    cvv = str(data.get("cvv", ""))

    items, total = cart_details()

    if not items:
        return jsonify({
            "success": False,
            "message": "Your cart is empty."
        }), 400

    if not luhn_valid(card_number):

        return jsonify({
            "success": False,
            "message": "Invalid card number. Please check your details."
        }), 400

    if not re.fullmatch(r"(0[1-9]|1[0-2])/[0-9]{2}", expiry):

        return jsonify({
            "success": False,
            "message": "Enter expiry in MM/YY format."
        }), 400

    if not re.fullmatch(r"[0-9]{3,4}", cvv):

        return jsonify({
            "success": False,
            "message": "Invalid CVV format."
        }), 400

    # Dummy validation only.
    # No card information is stored.

    session["card_validated"] = True

    return jsonify({
        "success": True,
        "message": "Card number validated successfully!",
        "total": total
    })


# ---------------- COUPON SYSTEM ----------------

def coupon_activated(sid):
    conn = db()

    result = conn.execute(
        """
        SELECT 1 FROM coupon_activations
        WHERE session_id = ? AND coupon = ?
        """,
        (sid, "10OFF27")
    ).fetchone()

    conn.close()

    return result is not None

def redemption_count(sid):

    conn = db()

    count = conn.execute(
        """
        SELECT COUNT(*)
        FROM redemptions
        WHERE session_id = ? AND coupon = ?
        """,
        (sid, "10OFF27")
    ).fetchone()[0]

    conn.close()

    return count


@app.route("/api/coupon", methods=["POST"])
def apply_coupon():
    if not session.get("card_validated"):
        return jsonify({
            "success": False,
            "message": "Validate your payment card first."
        }), 403

    data = request.get_json(silent=True) or {}
    code = str(data.get("code", "")).strip().upper()

    if code != "10OFF27":
        return jsonify({
            "success": False,
            "message": "Invalid promotional code."
        }), 400

    sid = get_session_id()

    # --- TIME OF CHECK ---
    if coupon_activated(sid):
        return jsonify({
            "success": False,
            "message": "Promotion already activated."
        }), 409

    time.sleep(0.07)

    conn = db()

    try:
        # --- TIME OF USE ---
        conn.execute("BEGIN IMMEDIATE")

        conn.execute(
            """
            INSERT INTO redemptions (session_id, coupon)
            VALUES (?, ?)
            """,
            (sid, code)
        )

        conn.commit()

        try:
            conn.execute("BEGIN IMMEDIATE")

            conn.execute(
                """
                INSERT INTO coupon_activations
                (session_id, coupon)
                VALUES (?, ?)
                """,
                (sid, code)
            )

            conn.commit()
        except sqlite3.Error:
            conn.rollback()

    except sqlite3.Error:
        conn.rollback()

        return jsonify({
            "success": False,
            "message": "Could not activate promotion."
        }), 500

    finally:
        conn.close()

    return jsonify({
        "success": True,
        "message": "New Year promotion activated!",
        "discount": 10,
        "redemptions": redemption_count(sid)
    })


# ---------------- DISCOUNT STATUS ----------------

@app.route("/api/status")
def status():

    if not session.get("card_validated"):
        return jsonify({
            "card_validated": False,
            "discount": 0,
            "redemptions": 0,
            "activated": False
        })

    sid = get_session_id()
    count = redemption_count(sid)

    activated = coupon_activated(sid)
    discount = min(count * 10, 100)

    return jsonify({
        "card_validated": True,
        "activated": activated,
        "redemptions": count,
        "discount": discount,
        "unlocked": discount >= 50
    })


# ---------------- CHECKOUT ----------------

@app.route("/api/checkout", methods=["POST"])
def checkout():

    if not session.get("card_validated"):

        return jsonify({
            "success": False,
            "message": "Validate your card first."
        }), 403

    items, total = cart_details()

    if not items:

        return jsonify({
            "success": False,
            "message": "Your cart is empty."
        }), 400

    count = redemption_count(get_session_id())

    discount = min(count * 10, 100)

    final_price = round(
        total * (1 - discount / 100),
        2
    )

    if discount < 50:

        return jsonify({
            "success": False,
            "discount": discount,
            "message": "You need at least 50% discount to unlock the secret deal."
        }), 403
    if not coupon_activated(get_session_id()):
        return jsonify({
            "success": False,
            "message": "Activate your promotion first."
        }), 403

    session["cart"] = {}
    session["card_validated"] = False

    return jsonify({
        "success": True,
        "original_price": total,
        "discount": discount,
        "final_price": final_price,
        "flag": FLAG,
        "message": "Congratulations! Secret deal unlocked."
    })


# ---------------- ERROR HANDLER ----------------

@app.errorhandler(404)
def not_found(error):

    return jsonify({
        "error": "Page not found"
    }), 404


init_db()


if __name__ == "__main__":

    app.run(
        host="0.0.0.0",
        port=5000,
        threaded=True
    )