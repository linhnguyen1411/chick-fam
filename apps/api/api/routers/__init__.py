from fastapi import APIRouter

from api.routers import auth, chickens, gacha, game_wallet, leaderboard, market, missions, websocket


api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(game_wallet.router)
api_router.include_router(chickens.router)
api_router.include_router(gacha.router)
api_router.include_router(market.router)
api_router.include_router(missions.router)
api_router.include_router(missions.achievements_router)
api_router.include_router(leaderboard.router)
api_router.include_router(websocket.router)

