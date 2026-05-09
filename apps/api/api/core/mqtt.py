import json

from asyncio_mqtt import Client

from api.core.config import settings


async def mqtt_publish(topic: str, payload: dict) -> None:
    # MQTT is used to send commands to the farm devices/NPC controllers.
    async with Client(
        hostname=settings.mqtt_host,
        port=settings.mqtt_port,
        username=settings.mqtt_username,
        password=settings.mqtt_password,
        client_id=settings.mqtt_client_id,
    ) as client:
        await client.publish(topic, json.dumps(payload), qos=1, retain=False)

