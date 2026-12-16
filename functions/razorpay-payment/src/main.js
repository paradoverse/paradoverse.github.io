import crypto from "crypto";

export default async ({ req, res, error }) => {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return res.json({ error: "Missing Razorpay keys" }, 500);
    }

    const payload =
      (req.bodyJson && Object.keys(req.bodyJson).length ? req.bodyJson : null) ||
      (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {});

    if (payload.action === "create_order") {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${auth}`,
        },
        body: JSON.stringify({
          amount: Math.round(Number(payload.amount)),
          currency: payload.currency || "INR",
          receipt: String(payload.receipt || "order").slice(0, 40),
        }),
      });
      const order = await rzpRes.json();
      if (!rzpRes.ok) {
        return res.json({ error: order.error?.description || "Order creation failed" }, 400);
      }
      return res.json({ id: order.id, amount: order.amount, currency: order.currency });
    }

    if (payload.action === "verify_payment") {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = payload;
      const expected = crypto
        .createHmac("sha256", keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");
      return res.json({ verified: expected === razorpay_signature });
    }

    return res.json({ error: "Invalid action" }, 400);
  } catch (err) {
    error(err.message);
    return res.json({ error: err.message }, 500);
  }
};
