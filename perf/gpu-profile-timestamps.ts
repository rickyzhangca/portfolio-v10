export interface PassSample {
  dispatches: number;
  draws: number;
  gpuNs?: number;
  kind: "compute" | "render";
  name: string;
}

// One pair per pass. Resolve only after the last measured submission: no
// round trips or extra submissions in the workload itself.
export function createTimer(device: GPUDevice) {
  const batches: { queries: GPUQuerySet; samples: PassSample[] }[] = [];
  const capacity = 1024;
  const supported = device.features.has("timestamp-query");

  function timestamps(sample: PassSample) {
    if (!supported) {
      return;
    }
    let batch = batches.at(-1);
    if (!batch || batch.samples.length === capacity) {
      batch = {
        queries: device.createQuerySet({
          count: capacity * 2,
          type: "timestamp",
        }),
        samples: [],
      };
      batches.push(batch);
    }
    const index = batch.samples.length * 2;
    batch.samples.push(sample);
    return {
      beginningOfPassWriteIndex: index,
      endOfPassWriteIndex: index + 1,
      querySet: batch.queries,
    };
  }

  async function read() {
    if (!batches.length) {
      return;
    }
    const stride = capacity * 16;
    const size = stride * batches.length;
    // QUERY_RESOLVE | COPY_SRC, COPY_DST | MAP_READ
    const resolve = device.createBuffer({ size, usage: 0x02_04 });
    const staging = device.createBuffer({ size, usage: 0x09 });
    try {
      const encoder = device.createCommandEncoder();
      for (const [i, { queries, samples }] of batches.entries()) {
        encoder.resolveQuerySet(
          queries,
          0,
          samples.length * 2,
          resolve,
          i * stride
        );
      }
      encoder.copyBufferToBuffer(resolve, 0, staging, 0, size);
      device.queue.submit([encoder.finish()]);
      await staging.mapAsync(1);
      const data = new BigUint64Array(staging.getMappedRange());
      for (const [i, { samples }] of batches.entries()) {
        for (const [j, sample] of samples.entries()) {
          const index = 2 * (i * capacity + j);
          const start = data[index];
          const end = data[index + 1];
          // Quantized timestamps can be equal for short passes.
          if (start > 0n && end >= start) {
            sample.gpuNs = Number(end - start);
          }
        }
      }
    } finally {
      staging.destroy();
      resolve.destroy();
      for (const { queries } of batches) {
        queries.destroy();
      }
    }
  }
  return { read, supported, timestamps };
}
