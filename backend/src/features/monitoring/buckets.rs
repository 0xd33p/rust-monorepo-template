use prometheus::proto;

#[derive(Clone, Default)]
pub(super) struct Buckets {
    upper_bounds: Vec<f64>,
    cumulative: Vec<u64>,
}

impl Buckets {
    pub(super) fn add(&mut self, histogram: &proto::Histogram) {
        let buckets = histogram.get_bucket();
        if self.cumulative.is_empty() {
            self.upper_bounds = buckets.iter().map(proto::Bucket::upper_bound).collect();
            self.cumulative = vec![0; buckets.len()];
        }
        if self.cumulative.len() != buckets.len() {
            return;
        }
        for (index, bucket) in buckets.iter().enumerate() {
            self.cumulative[index] =
                self.cumulative[index].saturating_add(bucket.cumulative_count());
        }
    }

    pub(super) fn add_cumulative(&mut self, other: &Self) {
        if self.cumulative.is_empty() {
            self.upper_bounds = other.upper_bounds.clone();
            self.cumulative = other.cumulative.clone();
            return;
        }
        if self.cumulative.len() != other.cumulative.len() {
            return;
        }
        for (slot, value) in self.cumulative.iter_mut().zip(other.cumulative.iter()) {
            *slot = slot.saturating_add(*value);
        }
    }

    pub(super) fn delta(&self, previous: &Self) -> Self {
        if self.cumulative.len() != previous.cumulative.len() {
            return self.clone();
        }
        let cumulative = self
            .cumulative
            .iter()
            .zip(previous.cumulative.iter())
            .map(|(current, previous)| current.saturating_sub(*previous))
            .collect();
        Self {
            upper_bounds: self.upper_bounds.clone(),
            cumulative,
        }
    }

    pub(super) fn total(&self) -> u64 {
        self.cumulative.last().copied().unwrap_or(0)
    }

    pub(super) fn quantile(&self, quantile: f64) -> f64 {
        let total = self.total();
        if total == 0 {
            return 0.0;
        }
        let rank = quantile * total as f64;
        if rank <= 0.0 {
            return 0.0;
        }
        let mut previous_upper = 0.0;
        let mut previous_cumulative = 0u64;
        for (upper, cumulative) in self
            .upper_bounds
            .iter()
            .copied()
            .zip(self.cumulative.iter().copied())
        {
            if cumulative as f64 >= rank {
                if !upper.is_finite() {
                    return previous_upper;
                }
                let in_bucket = cumulative.saturating_sub(previous_cumulative);
                if in_bucket == 0 {
                    return upper;
                }
                let fraction = (rank - previous_cumulative as f64) / in_bucket as f64;
                return previous_upper + (upper - previous_upper) * fraction;
            }
            previous_upper = upper;
            previous_cumulative = cumulative;
        }
        previous_upper
    }
}

#[cfg(test)]
mod tests {
    use super::Buckets;

    fn buckets(upper_bounds: &[f64], cumulative: &[u64]) -> Buckets {
        Buckets {
            upper_bounds: upper_bounds.to_vec(),
            cumulative: cumulative.to_vec(),
        }
    }

    #[test]
    fn quantiles_interpolate_within_the_matching_bucket() {
        let samples = buckets(&[0.1, 0.5, 1.0, f64::INFINITY], &[2, 4, 5, 5]);

        assert!((samples.quantile(0.5) - 0.2).abs() < 1e-9);
        assert!((samples.quantile(0.95) - 0.875).abs() < 1e-9);
        assert!((samples.quantile(0.99) - 0.975).abs() < 1e-9);
        assert!((samples.quantile(1.0) - 1.0).abs() < 1e-9);
    }

    #[test]
    fn delta_and_sum_keep_bucket_cumulative_counts() {
        let earlier = buckets(&[0.1, 0.5, f64::INFINITY], &[1, 2, 2]);
        let later = buckets(&[0.1, 0.5, f64::INFINITY], &[3, 6, 7]);
        let interval = later.delta(&earlier);

        assert_eq!(interval.total(), 5);
        assert!((interval.quantile(0.5) - 0.2).abs() < 1e-9);

        let mut combined = Buckets::default();
        combined.add_cumulative(&interval);
        combined.add_cumulative(&interval);
        assert_eq!(combined.total(), 10);
        assert!((combined.quantile(0.95) - 0.5).abs() < 1e-9);
    }
}
