import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { moneroRPC } from "@/lib/monero/rpc"

const SELLER_UPGRADE_FEE_USD = 1000 // $1000 USD fee for upgrading to seller

export async function POST(request: Request) {
  try {
    const { storeName, storeDescription } = await request.json()
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Check if user is already a seller
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single()

    if (profile?.role === "seller") {
      return NextResponse.json({ error: "Already a seller" }, { status: 400 })
    }

    // Generate XMR payment address using Monero RPC
    let xmrAddress: string
    let xmrAmount: number

    try {
      const addressResult = await moneroRPC.createAddress(0, `Seller upgrade for ${storeName}`)
      xmrAddress = addressResult.address

      // Convert fee amount to XMR using configured rate from environment
      // In production, this should be fetched from a price API like CoinGecko
      const xmrUsdRate = Number.parseFloat(process.env.XMR_USD_RATE || "100")
      xmrAmount = SELLER_UPGRADE_FEE_USD / xmrUsdRate
    } catch (moneroError) {
      console.error("[Upgrade API] Monero RPC error:", moneroError)
      return NextResponse.json({ error: "Failed to generate payment address" }, { status: 500 })
    }

    // Create upgrade request record
    const { data: upgrade, error: upgradeError } = await supabase
      .from("upgrade_requests")
      .insert({
        user_id: user.id,
        store_name: storeName,
        store_description: storeDescription,
        xmr_address: xmrAddress,
        xmr_amount: xmrAmount,
        status: "pending",
      })
      .select()
      .single()

    if (upgradeError) throw upgradeError

    return NextResponse.json({
      success: true,
      upgradeId: upgrade.id,
      xmrAddress,
      xmrAmount,
    })
  } catch (error) {
    console.error("[Upgrade API] Upgrade initiation error:", error)
    return NextResponse.json({ error: "Failed to initiate upgrade" }, { status: 500 })
  }
}
