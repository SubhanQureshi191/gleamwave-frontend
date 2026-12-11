"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTag, faTimes } from "@fortawesome/free-solid-svg-icons";
import { API_URL } from "@/lib/config";
import { validatePromo, PROMO_STORAGE_KEY } from "@/lib/promo";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";

// ── BRAND TOKENS ──────────────────────────────────────────────
const C = {
  white: "#FFFFFF",
  whiteOff: "#FDF8F3",
  maroon: "#6F4E37",
  maroonDark: "#4A2E22",
  maroonPale: "#F0E6DA",
  gold: "#B8956A",
  goldLight: "#E8D9C0",
  goldPale: "#F5EDE0",
  goldDark: "#8B6F47",
  text: "#3D2B1F",
  textMid: "#6B4F3A",
  textLight: "#A08070",
  success: "#10B981",
  error: "#EF4444",
};

const DELIVERY_CHARGES = 200;

export default function Checkout() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [total, setTotal] = useState(0);
  const [user, setUser] = useState(null);
  const [toast, setToast] = useState(null);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [placedOrderId, setPlacedOrderId] = useState(null);
  const [orderPendingApproval, setOrderPendingApproval] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ─── PROMO STATE ───
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null); // { code, discount }
  const [promoError, setPromoError] = useState("");

  // ─── ADVANCE PAYMENT STATE ───
  const [advanceScreenshots, setAdvanceScreenshots] = useState({});
  const [uploadingAdvance, setUploadingAdvance] = useState({});

  // ─── FORM STATE ───
  const [formData, setFormData] = useState({
    shipping_name: "",
    email: "",
    shipping_phone: "",
    shipping_address: "",
    city: "",
    postalCode: "",
    billing_address: "",
    sameAsShipping: true,
    payment_method: "cod",
    extra_note: "",
  });

  // ─── CHECK USER & CART ───
  useEffect(() => {
    const token = localStorage.getItem("token");
    const userData = localStorage.getItem("user");

    if (token && userData) {
      const userObj = JSON.parse(userData);
      setUser(userObj);
      setFormData(prev => ({
        ...prev,
        shipping_name: userObj.name || "",
        email: userObj.email || "",
        shipping_phone: userObj.phone || "",
      }));
      fetchServerCart();
    } else {
      setUser(null);
      fetchLocalCart();
    }

    // ─── Restore applied promo from localStorage ───
    try {
      const saved = localStorage.getItem(PROMO_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.code) {
          setAppliedPromo(parsed);
          setPromoInput(parsed.code);
        }
      }
    } catch (e) {
      // ignore corrupt storage
    }
  }, []);

  // ─── FETCH SERVER CART (Logged In) ───
  const fetchServerCart = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_URL}/cart`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch cart");

      setCartItems(data.items || []);
      const subtotalAmount = data.total || 0;
      setSubtotal(subtotalAmount);
      setTotal(subtotalAmount + DELIVERY_CHARGES);
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  // ─── FETCH LOCAL CART (Guest) ───
  const fetchLocalCart = async () => {
    try {
      const localCart = JSON.parse(localStorage.getItem("guest_cart") || "[]");

      if (localCart.length === 0) {
        setCartItems([]);
        setSubtotal(0);
        setTotal(DELIVERY_CHARGES);
        setLoading(false);
        return;
      }

      const itemsWithProducts = await Promise.all(
        localCart.map(async (item) => {
          try {
            const res = await fetch(`${API_URL}/products/${item.product_id}`);
            if (!res.ok) return null;
            const product = await res.json();

            let colorName = null;
            if (item.variant_id && product.variants) {
              const variant = product.variants.find((v) => v.id === item.variant_id);
              if (variant) {
                colorName = variant.color_name;
                if (variant.image_url) {
                  product.images = [{ image_url: variant.image_url, position: 0 }];
                }
              }
            }

            return {
              id: `${item.product_id}-${item.variant_id || "none"}`,
              product_id: item.product_id,
              variant_id: item.variant_id || null,
              color_name: colorName,
              quantity: item.quantity,
              product: product,
            };
          } catch (e) {
            return null;
          }
        })
      );

      const validItems = itemsWithProducts.filter(item => item !== null);
      setCartItems(validItems);

      const totalAmount = validItems.reduce(
        (sum, item) => sum + (item.product?.price || 0) * item.quantity,
        0
      );
      setSubtotal(totalAmount);
      setTotal(totalAmount + DELIVERY_CHARGES);
    } catch (error) {
      showToast("Failed to load cart", "error");
    } finally {
      setLoading(false);
    }
  };

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));

    if (name === "sameAsShipping" && checked) {
      setFormData(prev => ({
        ...prev,
        billing_address: prev.shipping_address,
      }));
    }
  };

  // ─── PROMO APPLY / REMOVE ───
  const handleApplyPromo = () => {
    const { discount, error } = validatePromo(promoInput, subtotal);

    if (error) {
      setPromoError(error);
      setAppliedPromo(null);
      localStorage.removeItem(PROMO_STORAGE_KEY);
      return;
    }

    const promoObj = { code: promoInput.trim().toUpperCase(), discount };
    setPromoError("");
    setAppliedPromo(promoObj);
    localStorage.setItem(PROMO_STORAGE_KEY, JSON.stringify(promoObj));
    showToast(`Promo code applied — you saved Rs. ${discount.toLocaleString()}`);
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError("");
    localStorage.removeItem(PROMO_STORAGE_KEY);
  };

  // ─── ADVANCE PAYMENT: which items need it, and are we ready to submit? ───
  const advanceRequiredItems = cartItems.filter((item) => item.product?.requires_advance);
  const totalAdvanceDue = advanceRequiredItems.reduce(
    (sum, item) => sum + (item.product?.advance_amount || 0) * item.quantity,
    0
  );
  const allAdvanceScreenshotsProvided = advanceRequiredItems.every(
    (item) => (advanceScreenshots[item.id] || []).length > 0
  );
  const anyAdvanceUploadInProgress = Object.values(uploadingAdvance).some(Boolean);

  const handleAdvanceScreenshotUpload = async (item, fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const invalidFile = files.find((f) => !f.type.startsWith("image/"));
    if (invalidFile) {
      showToast("Please upload image files only (screenshots)", "error");
      return;
    }

    setUploadingAdvance((prev) => ({ ...prev, [item.id]: true }));

    try {
      for (const file of files) {
        const form = new FormData();
        form.append("screenshot", file);
        form.append("product_id", item.product_id);

        const res = await fetch(`${API_URL}/orders/advance-screenshot`, {
          method: "POST",
          body: form,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to upload screenshot");

        setAdvanceScreenshots((prev) => ({
          ...prev,
          [item.id]: [...(prev[item.id] || []), data.url],
        }));
      }
      showToast(
        files.length > 1 ? `${files.length} screenshots uploaded` : "Screenshot uploaded",
        "success"
      );
    } catch (error) {
      showToast(error.message || "Failed to upload screenshot", "error");
    } finally {
      setUploadingAdvance((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleRemoveAdvanceScreenshot = (item, urlToRemove) => {
    setAdvanceScreenshots((prev) => ({
      ...prev,
      [item.id]: (prev[item.id] || []).filter((url) => url !== urlToRemove),
    }));
  };

  // ─── PLACE ORDER ───
  const handlePlaceOrder = async (e) => {
    e.preventDefault();

    if (!formData.shipping_name || !formData.shipping_address || !formData.city) {
      showToast("Please fill in all required fields", "error");
      return;
    }

    if (!formData.email) {
      showToast("Email is required", "error");
      return;
    }

    if (cartItems.length === 0) {
      showToast("Your cart is empty", "error");
      return;
    }

    if (!allAdvanceScreenshotsProvided) {
      showToast("Please upload the advance payment screenshot for every required item", "error");
      return;
    }

    setSubmitting(true);

    try {
      const orderData = {
        shipping_name: formData.shipping_name,
        shipping_phone: formData.shipping_phone,
        shipping_address: `${formData.shipping_address}, ${formData.city}`,
        billing_address: formData.sameAsShipping
          ? `${formData.shipping_address}, ${formData.city}`
          : formData.billing_address,
        payment_method: formData.payment_method,
        delivery_charges: DELIVERY_CHARGES,
        extra_note: formData.extra_note || "",
        city: formData.city,
        postalCode: formData.postalCode,
        promo_code: appliedPromo?.code || null,
      };

      let res;

      if (user) {
        const token = localStorage.getItem("token");
        res = await fetch(`${API_URL}/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...orderData,
            advance_screenshots: advanceScreenshots,
          }),
        });
      } else {
        const guestOrderData = {
          ...orderData,
          guest_email: formData.email,
          items: cartItems.map(item => ({
            product_id: item.product_id,
            variant_id: item.variant_id || null,
            quantity: item.quantity,
            advance_screenshot_urls: advanceScreenshots[item.id] || [],
          })),
        };

        res = await fetch(`${API_URL}/guest/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(guestOrderData),
        });
      }

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to place order");
      }

      const orderId = data.id || data.order?.id;
      const pendingApproval = !!data.needs_admin_approval;
      setPlacedOrderId(orderId);
      setOrderPendingApproval(pendingApproval);
      setOrderPlaced(true);

      showToast(
        pendingApproval
          ? "Order received! We're verifying your advance payment — you'll get a confirmation email once approved."
          : "Order placed successfully! Confirmation email sent.",
        "success"
      );

      // ─── CLEAR PROMO (order ho gaya) ───
      localStorage.removeItem(PROMO_STORAGE_KEY);

      // ─── CLEAR CART ───
      if (user) {
        await clearServerCart();
      } else {
        localStorage.removeItem("guest_cart");
      }

      setTimeout(() => {
        if (user) {
          router.push("/profile");
        } else {
          router.push(`/order-success?order_id=${orderId}&email=${encodeURIComponent(formData.email)}`);
        }
      }, 4000);

    } catch (error) {
      console.error("Order error:", error);
      showToast(error.message || "Failed to place order", "error");
      setOrderPlaced(false);
    } finally {
      setSubmitting(false);
    }
  };

  const clearServerCart = async () => {
    try {
      const token = localStorage.getItem("token");
      const cartRes = await fetch(`${API_URL}/cart`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const cartData = await cartRes.json();

      if (cartData.items && cartData.items.length > 0) {
        for (const item of cartData.items) {
          await fetch(`${API_URL}/cart/${item.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      }
    } catch (error) {
      console.error("Error clearing cart:", error);
    }
  };

  if (loading) {
    return (
      <div style={{
        display: "flex", justifyContent: "center", alignItems: "center",
        height: "100vh", backgroundColor: C.white,
      }}>
        <div style={{ fontSize: 24, color: C.maroon }}>Loading checkout...</div>
      </div>
    );
  }

  if (cartItems.length === 0 && !orderPlaced) {
    return (
      <div style={{
        backgroundColor: C.white, color: C.text,
        fontFamily: "'Georgia', 'Times New Roman', serif",
        minHeight: "100vh",
      }}>
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <Navbar
          activePage="checkout"
          onMenuClick={() => setSidebarOpen(true)}
          onLoginClick={() => router.push("/")}
        />
        <div style={{
          minHeight: "calc(100vh - 68px)", paddingTop: "68px",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <div style={{ textAlign: "center", padding: "40px" }}>
            <h2 style={{ fontSize: 28, color: C.maroonDark, marginBottom: 12 }}>
              Your cart is empty
            </h2>
            <p style={{ color: C.textLight, marginBottom: 24 }}>
              Add some items to your cart before checking out.
            </p>
            <Link href="/products">
              <button style={{
                padding: "12px 32px", borderRadius: 50, border: "none",
                backgroundColor: C.maroon, color: C.goldLight,
                fontSize: 14, cursor: "pointer", fontFamily: "inherit",
              }}>
                Continue Shopping
              </button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ─── COMPUTED TOTALS ───
  const discountAmount = appliedPromo ? appliedPromo.discount : 0;
  const grandTotal = subtotal - discountAmount + DELIVERY_CHARGES;

  return (
    <div style={{
      backgroundColor: C.white, color: C.text,
      fontFamily: "'Georgia', 'Times New Roman', serif",
      minHeight: "100vh", paddingTop: "80px", overflowX: "clip",
    }}>
      {toast && (
        <div style={{
          position: "fixed", top: 24, right: 24, zIndex: 999,
          backgroundColor: toast.type === "error" ? C.error : C.success,
          color: C.white, padding: "12px 20px", borderRadius: 14,
          fontSize: 14, boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
          animation: "fadeIn 0.3s ease", maxWidth: "400px",
        }}>
          {toast.message}
        </div>
      )}

      {orderPlaced && (
        <div style={{
          position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)",
          backdropFilter: "blur(8px)", zIndex: 1000,
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: "20px",
        }}>
          <div style={{
            backgroundColor: C.white, borderRadius: 24,
            padding: "48px 40px", maxWidth: "500px", width: "100%",
            textAlign: "center", boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
          }}>
            <div style={{
              width: 80, height: 80, borderRadius: "50%",
              backgroundColor: C.success, color: "white",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 40, margin: "0 auto 20px",
            }}>
              ✓
            </div>
            <h2 style={{ fontSize: 26, color: C.maroonDark, marginBottom: 8 }}>
              {orderPendingApproval ? "Order Received!" : "Order Placed!"}
            </h2>
            <p style={{ color: C.textMid, marginBottom: 6 }}>
              Order ID: <strong>#{placedOrderId}</strong>
            </p>
            <p style={{ color: C.textLight, fontSize: 14, marginBottom: 20 }}>
              {orderPendingApproval
                ? <>We're verifying your advance payment screenshot. You'll receive a confirmation email at <strong>{formData.email}</strong> once it's approved.</>
                : <>A confirmation email has been sent to <strong>{formData.email}</strong></>}
            </p>
            <p style={{ color: C.textLight, fontSize: 13 }}>
              Redirecting... Please wait
            </p>
          </div>
        </div>
      )}

      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <Navbar
        activePage="checkout"
        onMenuClick={() => setSidebarOpen(true)}
        onLoginClick={() => router.push("/")}
      />

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "40px 24px" }}>

        {!user && (
          <div style={{
            backgroundColor: C.goldPale,
            border: `1px solid ${C.gold}`,
            borderRadius: 12,
            padding: "12px 18px",
            marginBottom: 24,
            fontSize: 13,
            color: C.textMid,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}>
            <span>
              <strong>Guest Checkout:</strong> No account needed. Just fill your details below.
            </span>
          </div>
        )}

        <h1 style={{
          fontSize: "clamp(2rem, 3vw, 2.8rem)", fontWeight: 700,
          color: C.maroonDark, marginBottom: 8,
        }}>
          Checkout
        </h1>
        <p style={{ color: C.textLight, marginBottom: 32 }}>
          Fill in your details to complete your order
        </p>

        <div style={{
          display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", gap: 40,
        }} className="checkout-grid">

          {/* ─── LEFT: FORM ─── */}
          <div style={{ minWidth: 0 }}>
            <form onSubmit={handlePlaceOrder}>
              {/* Personal Information */}
              <div style={{
                backgroundColor: C.whiteOff, borderRadius: 16,
                padding: "24px", marginBottom: 24,
                border: `2px solid ${C.goldPale}`,
              }}>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: C.maroonDark, marginBottom: 16 }}>
                  Personal Information
                </h3>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                    Full Name *
                  </label>
                  <input
                    type="text"
                    name="shipping_name"
                    value={formData.shipping_name}
                    onChange={handleChange}
                    style={{
                      width: "100%", padding: "12px 16px",
                      borderRadius: 12, border: `2px solid ${C.goldPale}`,
                      fontSize: 14, fontFamily: "inherit", outline: "none",
                      backgroundColor: C.white,
                    }}
                    onFocus={(e) => e.target.style.borderColor = C.maroon}
                    onBlur={(e) => e.target.style.borderColor = C.goldPale}
                    required
                  />
                </div>

                <div className="checkout-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 16 }}>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                      Email *
                    </label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      style={{
                        width: "100%", padding: "12px 16px",
                        borderRadius: 12, border: `2px solid ${C.goldPale}`,
                        fontSize: 14, fontFamily: "inherit", outline: "none",
                        backgroundColor: C.white,
                      }}
                      onFocus={(e) => e.target.style.borderColor = C.maroon}
                      onBlur={(e) => e.target.style.borderColor = C.goldPale}
                      required
                    />
                  </div>

                  <div style={{ marginBottom: 16 }}>
                    <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      name="shipping_phone"
                      value={formData.shipping_phone}
                      onChange={handleChange}
                      style={{
                        width: "100%", padding: "12px 16px",
                        borderRadius: 12, border: `2px solid ${C.goldPale}`,
                        fontSize: 14, fontFamily: "inherit", outline: "none",
                        backgroundColor: C.white,
                      }}
                      onFocus={(e) => e.target.style.borderColor = C.maroon}
                      onBlur={(e) => e.target.style.borderColor = C.goldPale}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Shipping Address */}
              <div style={{
                backgroundColor: C.whiteOff, borderRadius: 16,
                padding: "24px", marginBottom: 24,
                border: `2px solid ${C.goldPale}`,
              }}>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: C.maroonDark, marginBottom: 16 }}>
                  Shipping Address
                </h3>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                    Address *
                  </label>
                  <input
                    type="text"
                    name="shipping_address"
                    value={formData.shipping_address}
                    onChange={handleChange}
                    placeholder="Street address, house number"
                    style={{
                      width: "100%", padding: "12px 16px",
                      borderRadius: 12, border: `2px solid ${C.goldPale}`,
                      fontSize: 14, fontFamily: "inherit", outline: "none",
                      backgroundColor: C.white,
                    }}
                    onFocus={(e) => e.target.style.borderColor = C.maroon}
                    onBlur={(e) => e.target.style.borderColor = C.goldPale}
                    required
                  />
                </div>

                <div className="checkout-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 16 }}>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                      City *
                    </label>
                    <input
                      type="text"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                      placeholder="e.g., Lahore"
                      style={{
                        width: "100%", padding: "12px 16px",
                        borderRadius: 12, border: `2px solid ${C.goldPale}`,
                        fontSize: 14, fontFamily: "inherit", outline: "none",
                        backgroundColor: C.white,
                      }}
                      onFocus={(e) => e.target.style.borderColor = C.maroon}
                      onBlur={(e) => e.target.style.borderColor = C.goldPale}
                      required
                    />
                  </div>

                  <div style={{ marginBottom: 16 }}>
                    <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                      Postal Code
                    </label>
                    <input
                      type="text"
                      name="postalCode"
                      value={formData.postalCode}
                      onChange={handleChange}
                      placeholder="e.g., 54000"
                      style={{
                        width: "100%", padding: "12px 16px",
                        borderRadius: 12, border: `2px solid ${C.goldPale}`,
                        fontSize: 14, fontFamily: "inherit", outline: "none",
                        backgroundColor: C.white,
                      }}
                      onFocus={(e) => e.target.style.borderColor = C.maroon}
                      onBlur={(e) => e.target.style.borderColor = C.goldPale}
                    />
                  </div>
                </div>
              </div>

              {/* Billing Address */}
              <div style={{
                backgroundColor: C.whiteOff, borderRadius: 16,
                padding: "24px", marginBottom: 24,
                border: `2px solid ${C.goldPale}`,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                  <input
                    type="checkbox"
                    name="sameAsShipping"
                    checked={formData.sameAsShipping}
                    onChange={handleChange}
                    style={{ width: 18, height: 18, accentColor: C.maroon, cursor: "pointer" }}
                  />
                  <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, cursor: "pointer" }}>
                    Billing address same as shipping
                  </label>
                </div>

                {!formData.sameAsShipping && (
                  <div>
                    <label style={{ fontSize: 14, fontWeight: 500, color: C.textMid, display: "block", marginBottom: 4 }}>
                      Billing Address *
                    </label>
                    <input
                      type="text"
                      name="billing_address"
                      value={formData.billing_address}
                      onChange={handleChange}
                      placeholder="Enter billing address"
                      style={{
                        width: "100%", padding: "12px 16px",
                        borderRadius: 12, border: `2px solid ${C.goldPale}`,
                        fontSize: 14, fontFamily: "inherit", outline: "none",
                        backgroundColor: C.white,
                      }}
                      onFocus={(e) => e.target.style.borderColor = C.maroon}
                      onBlur={(e) => e.target.style.borderColor = C.goldPale}
                    />
                  </div>
                )}
              </div>

              {/* ─── ADVANCE PAYMENT REQUIRED ─── */}
              {advanceRequiredItems.length > 0 && (
                <div style={{
                  backgroundColor: "#FFFBEB", borderRadius: 16,
                  padding: "24px", marginBottom: 24,
                  border: `2px solid #F5C453`,
                }}>
                  <h3 style={{ fontSize: 18, fontWeight: 700, color: C.maroonDark, marginBottom: 6 }}>
                    Advance Payment Required
                  </h3>
                  <p style={{ fontSize: 13, color: C.textMid, marginBottom: 8, lineHeight: 1.6 }}>
                    The item(s) below are handmade to order and require an advance payment before we can start. Please send the amount shown via EasyPaisa and attach a screenshot for each item.
                  </p>
                  <div style={{
                    padding: "10px 14px", backgroundColor: "#FEF3C7", borderRadius: 8,
                    fontSize: 13, color: "#92400E", marginBottom: 16, lineHeight: 1.6,
                  }}>
                    <span style={{ fontWeight: 600 }}>Account Title:</span> Ariba Atiq
                    <br />
                    <span style={{ fontWeight: 600 }}>Account Number:</span> 03192206562
                    <br />
                    <span style={{ fontWeight: 600 }}>Total Advance Due:</span> Rs. {totalAdvanceDue.toLocaleString()}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {advanceRequiredItems.map((item) => {
                      const screenshotUrls = advanceScreenshots[item.id] || [];
                      const isUploading = !!uploadingAdvance[item.id];
                      const lineAdvance = (item.product?.advance_amount || 0) * item.quantity;

                      return (
                        <div
                          key={item.id}
                          style={{
                            padding: "14px 16px",
                            backgroundColor: C.white,
                            borderRadius: 12,
                            border: `2px solid ${screenshotUrls.length > 0 ? C.success : C.goldPale}`,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                            <div>
                              <div style={{ fontSize: 14, fontWeight: 600, color: C.maroonDark }}>
                                {item.product?.name}
                                {item.color_name && (
                                  <span style={{ fontWeight: 400, color: C.textLight }}> ({item.color_name})</span>
                                )}
                              </div>
                              <div style={{ fontSize: 12, color: C.textLight }}>
                                Advance required: Rs. {lineAdvance.toLocaleString()} (Qty: {item.quantity})
                              </div>
                            </div>
                            {screenshotUrls.length > 0 && (
                              <span style={{ fontSize: 12, fontWeight: 600, color: C.success }}>
                                ✓ {screenshotUrls.length} screenshot{screenshotUrls.length > 1 ? "s" : ""} attached
                              </span>
                            )}
                          </div>

                          {screenshotUrls.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                              {screenshotUrls.map((url, idx) => (
                                <div
                                  key={url + idx}
                                  style={{ position: "relative", width: 64, height: 64, flexShrink: 0 }}
                                >
                                  <a href={url} target="_blank" rel="noopener noreferrer">
                                    <img
                                      src={url}
                                      alt={`Advance payment screenshot ${idx + 1}`}
                                      style={{
                                        width: "100%", height: "100%", objectFit: "cover",
                                        borderRadius: 8, border: `2px solid ${C.goldPale}`,
                                        display: "block",
                                      }}
                                    />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAdvanceScreenshot(item, url)}
                                    aria-label="Remove screenshot"
                                    style={{
                                      position: "absolute", top: -8, right: -8,
                                      width: 22, height: 22, borderRadius: "50%",
                                      border: "none", backgroundColor: C.error,
                                      color: "#fff", fontSize: 13, fontWeight: 700,
                                      cursor: "pointer", display: "flex",
                                      alignItems: "center", justifyContent: "center",
                                      lineHeight: 1, padding: 0,
                                      boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
                                    }}
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          <label
                            style={{
                              display: "inline-flex", alignItems: "center", gap: 8,
                              padding: "8px 16px", borderRadius: 30,
                              border: `2px solid ${C.maroon}`,
                              backgroundColor: screenshotUrls.length > 0 ? C.white : C.maroon,
                              color: screenshotUrls.length > 0 ? C.maroon : C.goldLight,
                              fontSize: 12, fontWeight: 600, cursor: "pointer",
                              opacity: isUploading ? 0.6 : 1,
                            }}
                          >
                            {isUploading
                              ? "Uploading..."
                              : screenshotUrls.length > 0
                              ? "Add More Screenshots"
                              : "Upload Screenshot(s) *"}
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={isUploading}
                              onChange={(e) => {
                                handleAdvanceScreenshotUpload(item, e.target.files);
                                e.target.value = "";
                              }}
                              style={{ display: "none" }}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Order Instructions */}
              <div style={{
                backgroundColor: C.whiteOff, borderRadius: 16,
                padding: "24px", marginBottom: 24,
                border: `2px solid ${C.goldPale}`,
              }}>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: C.maroonDark, marginBottom: 16 }}>
                  Order Instructions
                </h3>
                <p style={{ fontSize: 13, color: C.textLight, marginBottom: 12 }}>
                  Any special instructions or delivery notes? Let us know!
                </p>
                <textarea
                  name="extra_note"
                  value={formData.extra_note}
                  onChange={handleChange}
                  rows={3}
                  placeholder="e.g., Please deliver after 5 PM, Gift wrapping required, etc."
                  style={{
                    width: "100%", padding: "12px 16px",
                    borderRadius: 12, border: `2px solid ${C.goldPale}`,
                    fontSize: 14, fontFamily: "inherit", outline: "none",
                    backgroundColor: C.white, resize: "vertical",
                  }}
                  onFocus={(e) => e.target.style.borderColor = C.maroon}
                  onBlur={(e) => e.target.style.borderColor = C.goldPale}
                />
              </div>

              {/* Payment Method */}
              <div style={{
                backgroundColor: C.whiteOff, borderRadius: 16,
                padding: "24px", marginBottom: 24,
                border: `2px solid ${C.goldPale}`,
              }}>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: C.maroonDark, marginBottom: 16 }}>
                  Payment Method
                </h3>

                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <label style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "14px 16px", borderRadius: 12,
                    border: `2px solid ${formData.payment_method === "cod" ? C.maroon : C.goldPale}`,
                    backgroundColor: formData.payment_method === "cod" ? C.goldPale : C.white,
                    cursor: "pointer",
                  }}>
                    <input
                      type="radio"
                      name="payment_method"
                      value="cod"
                      checked={formData.payment_method === "cod"}
                      onChange={handleChange}
                      style={{ accentColor: C.maroon, width: 18, height: 18 }}
                    />
                    <div>
                      <div style={{ fontWeight: 600, color: C.text }}>Cash on Delivery</div>
                      <div style={{ fontSize: 12, color: C.textLight }}>Pay when you receive your order</div>
                    </div>
                  </label>

                  <label style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "14px 16px", borderRadius: 12,
                    border: `2px solid ${formData.payment_method === "easypaisa" ? C.maroon : C.goldPale}`,
                    backgroundColor: formData.payment_method === "easypaisa" ? C.goldPale : C.white,
                    cursor: "pointer",
                  }}>
                    <input
                      type="radio"
                      name="payment_method"
                      value="easypaisa"
                      checked={formData.payment_method === "easypaisa"}
                      onChange={handleChange}
                      style={{ accentColor: C.maroon, width: 18, height: 18 }}
                    />
                    <div>
                      <div style={{ fontWeight: 600, color: C.text }}>EasyPaisa</div>
                      <div style={{ fontSize: 13, color: C.textLight }}>
                        Account: 03192206562 • Ariba Atiq
                      </div>
                      {formData.payment_method === "easypaisa" && (
                        <div style={{
                          marginTop: 8, padding: "12px 16px",
                          backgroundColor: "#FEF3C7", borderRadius: 8,
                          fontSize: 13, color: "#92400E", lineHeight: 1.5,
                        }}>
                          Please send payment to the above EasyPaisa account and share screenshot on WhatsApp.
                          <br />
                          <span style={{ fontWeight: 600 }}>Account Title:</span> Ariba Atiq
                          <br />
                          <span style={{ fontWeight: 600 }}>Account Number:</span> 031922206562
                        </div>
                      )}
                    </div>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || anyAdvanceUploadInProgress || !allAdvanceScreenshotsProvided}
                style={{
                  width: "100%", padding: "16px",
                  borderRadius: 14, border: "none",
                  backgroundColor: (submitting || anyAdvanceUploadInProgress || !allAdvanceScreenshotsProvided) ? C.textLight : C.maroon,
                  color: C.goldLight, fontSize: 16, fontWeight: 600,
                  cursor: (submitting || anyAdvanceUploadInProgress || !allAdvanceScreenshotsProvided) ? "not-allowed" : "pointer",
                  fontFamily: "inherit", opacity: (submitting || anyAdvanceUploadInProgress || !allAdvanceScreenshotsProvided) ? 0.7 : 1,
                }}
              >
                {submitting
                  ? "Placing Order..."
                  : !allAdvanceScreenshotsProvided
                  ? "Upload Advance Payment Screenshot(s) to Continue"
                  : "Place Order"}
              </button>

              <p style={{
                textAlign: "center", fontSize: 12,
                color: C.textLight, marginTop: 12,
              }}>
                You will receive a confirmation email after placing order
              </p>
            </form>
          </div>

          {/* ─── RIGHT: ORDER SUMMARY ─── */}
          <div style={{
            backgroundColor: C.whiteOff, borderRadius: 16,
            padding: "24px", border: `2px solid ${C.goldPale}`,
            height: "fit-content", position: "sticky", top: 100,
          }}>
            <h3 style={{ fontSize: 20, fontWeight: 700, color: C.maroonDark, marginBottom: 16 }}>
              Order Summary
            </h3>

            <div style={{ maxHeight: 300, overflowY: "auto", marginBottom: 16 }}>
              {cartItems.map((item) => (
                <div key={item.id} style={{
                  display: "flex", gap: 12,
                  padding: "12px 0", borderBottom: `1px solid ${C.goldPale}`,
                }}>
                  <div style={{
                    width: 50, height: 50, borderRadius: 8,
                    background: `linear-gradient(135deg, ${C.maroonPale}, ${C.goldPale})`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 24, flexShrink: 0, overflow: "hidden",
                  }}>
                    {item.product?.images?.[0]?.image_url ? (
                      <img
                        src={item.product.images[0].image_url}
                        alt={item.product.name}
                        style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8 }}
                      />
                    ) : null}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: C.maroonDark }}>
                      {item.product?.name || "Product"}
                    </div>
                    <div style={{ fontSize: 12, color: C.textLight }}>
                      {item.color_name && <span style={{ color: C.maroonDark, fontWeight: 600 }}>{item.color_name} · </span>}
                      Qty: {item.quantity}
                    </div>
                    {item.product?.requires_advance && (
                      <div style={{ fontSize: 11, color: "#92400E", fontWeight: 600, marginTop: 2 }}>
                        Advance required
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: C.maroon }}>
                    Rs. {((item.product?.price || 0) * item.quantity).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ paddingTop: 16, borderTop: `2px solid ${C.goldPale}` }}>
              <div style={{
                display: "flex", justifyContent: "space-between",
                padding: "8px 0", fontSize: 14, color: C.textMid,
              }}>
                <span>Subtotal</span>
                <span>Rs. {subtotal.toLocaleString()}</span>
              </div>
              <div style={{
                display: "flex", justifyContent: "space-between",
                padding: "8px 0", fontSize: 14, color: C.textMid,
              }}>
                <span>Delivery Charges</span>
                <span style={{ fontWeight: 600, color: C.maroon }}>
                  Rs. {DELIVERY_CHARGES.toLocaleString()}
                </span>
              </div>

              {/* ─── DISCOUNT ROW ─── */}
              {appliedPromo && (
                <div style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "8px 0", fontSize: 14, color: C.success, fontWeight: 600,
                }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    Discount ({appliedPromo.code})
                    <button
                      type="button"
                      onClick={handleRemovePromo}
                      aria-label="Remove promo code"
                      style={{
                        background: "transparent", border: "none", cursor: "pointer",
                        color: C.error, padding: 0, display: "flex", alignItems: "center",
                      }}
                    >
                      <FontAwesomeIcon icon={faTimes} style={{ fontSize: 11 }} />
                    </button>
                  </span>
                  <span>- Rs. {discountAmount.toLocaleString()}</span>
                </div>
              )}

              {totalAdvanceDue > 0 && (
                <div style={{
                  display: "flex", justifyContent: "space-between",
                  padding: "8px 0", fontSize: 14, color: "#92400E",
                }}>
                  <span>Advance Due Now (EasyPaisa)</span>
                  <span style={{ fontWeight: 600 }}>
                    Rs. {totalAdvanceDue.toLocaleString()}
                  </span>
                </div>
              )}

              <div style={{
                display: "flex", justifyContent: "space-between",
                padding: "16px 0 8px", fontSize: 22, fontWeight: 700,
                color: C.maroonDark, borderTop: `2px solid ${C.goldPale}`,
              }}>
                <span>Total</span>
                <span style={{ color: C.maroon }}>Rs. {grandTotal.toLocaleString()}</span>
              </div>
            </div>

            {/* ─── PROMO CODE INPUT ─── */}
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.goldPale}` }}>
              <label style={{
                fontSize: 12, fontWeight: 600, color: C.textMid,
                display: "block", marginBottom: 6,
                textTransform: "uppercase", letterSpacing: "0.05em",
              }}>
                <FontAwesomeIcon icon={faTag} style={{ marginRight: 6, fontSize: 11 }} />
                Promo Code
              </label>

              {appliedPromo ? (
                <div style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "10px 14px", borderRadius: 10,
                  backgroundColor: "#D1FAE5", border: `2px solid ${C.success}`,
                  fontSize: 13, color: C.success, fontWeight: 600,
                }}>
                  <span>
                    <FontAwesomeIcon icon={faTag} style={{ marginRight: 6 }} />
                    {appliedPromo.code} applied
                  </span>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    style={{
                      background: "transparent", border: "none", cursor: "pointer",
                      color: C.error, fontSize: 12, textDecoration: "underline",
                      fontFamily: "inherit",
                    }}
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value.toUpperCase());
                      setPromoError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyPromo();
                      }
                    }}
                    placeholder="e.g. AK10"
                    style={{
                      flex: 1, minWidth: 0, padding: "10px 14px",
                      borderRadius: 10, border: `2px solid ${C.goldPale}`,
                      fontSize: 13, fontFamily: "inherit", outline: "none",
                      backgroundColor: C.white, textTransform: "uppercase",
                    }}
                    onFocus={(e) => (e.target.style.borderColor = C.maroon)}
                    onBlur={(e) => (e.target.style.borderColor = C.goldPale)}
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    disabled={!promoInput.trim()}
                    style={{
                      padding: "10px 18px", borderRadius: 10,
                      border: "none",
                      backgroundColor: promoInput.trim() ? C.maroon : C.textLight,
                      color: C.goldLight, fontSize: 13, fontWeight: 600,
                      cursor: promoInput.trim() ? "pointer" : "not-allowed",
                      fontFamily: "inherit",
                    }}
                  >
                    Apply
                  </button>
                </div>
              )}

              {promoError && (
                <p style={{ color: C.error, fontSize: 12, marginTop: 6, margin: "6px 0 0" }}>
                  {promoError}
                </p>
              )}

              {!appliedPromo && !promoError && (
                <p style={{ color: C.textLight, fontSize: 11, marginTop: 6, margin: "6px 0 0" }}>
                  Enter <strong>AK10</strong> for 10% off on orders above Rs. 500
                </p>
              )}
            </div>

            <Link href="/cart" style={{
              display: "block", textAlign: "center",
              marginTop: 16, color: C.textLight,
              fontSize: 13, textDecoration: "underline",
            }}>
              ← Back to Cart
            </Link>
          </div>
        </div>
      </div>

      <footer style={{
        padding: "28px 24px", textAlign: "center",
        borderTop: `2px solid ${C.goldPale}`,
        backgroundColor: C.whiteOff, marginTop: 40,
      }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: C.maroonDark, marginBottom: 4 }}>
          gleamwave
        </div>
        <div style={{ fontSize: 12, color: C.textLight }}>
          © 2025 Gleamwave · Handcrafted Resin Art · Made with Love in Pakistan
        </div>
      </footer>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (max-width: 768px) {
          .checkout-grid { grid-template-columns: minmax(0, 1fr) !important; gap: 24px !important; }
        }
        @media (max-width: 600px) {
          .checkout-two-col { grid-template-columns: minmax(0, 1fr) !important; gap: 0 !important; }
        }
      `}</style>
    </div>
  );
}