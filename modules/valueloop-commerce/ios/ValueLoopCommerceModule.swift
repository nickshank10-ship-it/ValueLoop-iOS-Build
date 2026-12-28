import ExpoModulesCore
import StoreKit
import GoogleMobileAds

// Product scope is intentionally narrow: no consumables, subscriptions,
// external payment processor, user identifiers, or receipt upload.
public final class ValueLoopCommerceModule: Module {
  private let productID = "app.p5ea32911fa4e49ae9f5330c282e5943e.proreports"
  // No production/sandbox transactions are enabled until the app-specific
  // product, price, Apple agreements and signed native QA are authorized.
  private let purchaseEnabled = false

  public func definition() -> ModuleDefinition {
    Name("ValueLoopCommerce")

    // The RN wrapper's v17.6.1 first-party-ID method is a JS stub.
    // Use the real Google iOS SDK, only after explicit beta opt-in and UMP.
    // No ad request, initialization, ATT prompt, or user-record access here.
    AsyncFunction("prepareTestAdsPrivacy") { () -> Bool in
      MobileAds.shared.requestConfiguration.setPublisherFirstPartyIDEnabled(false)
      return true
    }.runOnQueue(.main)

    AsyncFunction("catalog") { () async throws -> [[String: String]] in
      guard self.purchaseEnabled else { return [] }
      return try await Product.products(for: [self.productID])
        .filter { $0.id == self.productID && $0.type == .nonConsumable }
        .map { ["id": $0.id, "name": $0.displayName, "price": $0.displayPrice] }
    }

    AsyncFunction("hasProReports") { () async -> Bool in
      guard self.purchaseEnabled else { return false }
      return await self.verifiedEntitlement()
    }

    AsyncFunction("purchaseProReports") { () async throws -> String in
      guard self.purchaseEnabled else { return "disabled" }
      guard let product = try await Product.products(for: [self.productID])
        .first(where: { $0.id == self.productID && $0.type == .nonConsumable }) else { return "unavailable" }
      switch try await product.purchase() {
      case .success(let result):
        guard case .verified(let transaction) = result,
              transaction.productID == self.productID,
              transaction.revocationDate == nil else { return "unverified" }
        await transaction.finish()
        return await self.verifiedEntitlement() ? "purchased" : "unverified"
      case .pending: return "pending"
      case .userCancelled: return "cancelled"
      @unknown default: return "unavailable"
      }
    }

    AsyncFunction("restoreProReports") { () async throws -> Bool in
      guard self.purchaseEnabled else { return false }
      try await AppStore.sync()
      return await self.verifiedEntitlement()
    }
  }

  private func verifiedEntitlement() async -> Bool {
    for await result in Transaction.currentEntitlements {
      if case .verified(let transaction) = result,
         transaction.productID == productID, transaction.revocationDate == nil {
        return true
      }
    }
    return false
  }
}
