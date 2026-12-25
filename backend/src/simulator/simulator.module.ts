import { Module } from "@nestjs/common";
import { PredictionsModule } from "../predictions/predictions.module";
import { OutboxModule } from "../outbox/outbox.module";
import { SimulatorService } from "./simulator.service";

@Module({
  imports: [PredictionsModule, OutboxModule],
  providers: [SimulatorService],
  exports: [SimulatorService],
})
export class SimulatorModule {}
