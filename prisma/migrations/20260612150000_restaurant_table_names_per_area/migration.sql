DROP INDEX IF EXISTS "RestaurantTable_clientId_name_key";

CREATE UNIQUE INDEX "RestaurantTable_diningAreaId_name_key"
ON "RestaurantTable"("diningAreaId", "name");
