from api.schemas.game import WalletData


class FTKService:
    async def get_wallet(self, user_id: str) -> WalletData:
        return WalletData(user_id=user_id, ftk_balance=1000.0, exp_points=250, level=3)

