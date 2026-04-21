<?php

namespace App\Console\Commands;

use App\Models\Subscription;
use App\Services\SubscriptionService;
use Illuminate\Console\Command;

class ProcessScheduledPlanChanges extends Command
{
    protected $signature = 'subscriptions:process-scheduled';
    protected $description = 'Process scheduled plan changes for expired subscriptions';

    public function handle(SubscriptionService $subscriptionService): int
    {
        $subscriptions = Subscription::query()
            ->whereNotNull('scheduled_plan_id')
            ->where('ends_at', '<=', now())
            ->with(['user', 'scheduledPlan'])
            ->get();

        $count = 0;

        foreach ($subscriptions as $subscription) {
            $newPlan = $subscription->scheduledPlan;
            
            if (!$newPlan) {
                $subscription->update(['scheduled_plan_id' => null]);
                continue;
            }

            $this->info("Processing: User #{$subscription->user_id} -> Plan: {$newPlan->name}");

            try {
                $subscriptionService->subscribe(
                    $subscription->user,
                    $newPlan,
                    'scheduled',
                    null
                );
                $count++;
            } catch (\Exception $e) {
                $this->error("Failed for user #{$subscription->user_id}: {$e->getMessage()}");
            }
        }

        $this->info("Processed {$count} scheduled plan changes");
        
        return Command::SUCCESS;
    }
}