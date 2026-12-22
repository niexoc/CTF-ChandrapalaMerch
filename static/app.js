
async function addToCart(productId) {

    try {

        const response = await fetch("/api/cart/add", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                product_id: productId,
                quantity: 1
            })

        });


        const result = await response.json();


        if (!response.ok) {

            showToast(
                result.error || "Could not add product."
            );

            return;
        }


        showToast("Added to your bag!");

        refreshCart();


    } catch (error) {

        showToast("Something went wrong.");

    }

}



async function refreshCart() {

    try {

        const response = await fetch("/api/cart");

        const cart = await response.json();


        document.getElementById("cart-count").textContent =
            cart.count;


        document.getElementById("cart-summary").textContent =
            `${cart.count} items · $${cart.total.toFixed(2)}`;


        document.getElementById("purchase-button").disabled =
            cart.count === 0;


    } catch (error) {

        console.error("Could not load cart.");

    }

}



function purchase() {

    window.location.href = "/payment";

}



function showToast(message) {

    const toast = document.getElementById("toast");

    toast.textContent = message;

    toast.classList.add("show");


    setTimeout(() => {

        toast.classList.remove("show");

    }, 2200);

}



// INITIALIZE CART

refreshCart();
